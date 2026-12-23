import io
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import jwt
import pytest
from PIL import Image
from PIL.PngImagePlugin import PngInfo

from app.db import ensure_indexes, object_id, utcnow
from tests.conftest import LOCATION, demo_headers, image_bytes, needs_mongo, save_defect, upload


def test_analysis_returns_detections_and_public_images(client, tech_headers, pipeline):
    response = upload(client, tech_headers, railCrop="never")

    assert response.status_code == 201
    analysis = response.json()
    assert analysis["verdict"] == "damage"
    assert analysis["primary"]["label"] == "Squats"
    assert analysis["primary"]["severity"] == "high"
    assert pipeline.calls == ["never"]
    assert analysis["primary"]["box"] == [0.1, 0.1, 0.4, 0.4]
    assert analysis["railBox"] == [0, 0.25, 1, 0.75]
    timings = analysis["timingsMs"]
    assert timings["total"] >= timings["queue"] >= 0


def test_one_photo_and_one_thumbnail_are_stored(client, db, tech_headers):
    exif = Image.Exif()
    exif[0x010F] = "Phone maker"
    data = image_bytes((3000, 2000), "JPEG", exif=exif)
    analysis = upload(client, tech_headers, data=data).json()

    assert analysis["imageSize"] == [1280, 853]
    assert db.images.count_documents({}) == 2
    for key, size in (("photoId", (1280, 853)), ("thumbnailId", (320, 213))):
        response = client.get(f"/api/images/{analysis[key]}")
        assert response.headers["content-type"] == "image/jpeg"
        stored = Image.open(io.BytesIO(response.content))
        assert stored.size == size
        assert not stored.getexif(), "the photo's metadata, GPS position included, is not kept"


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_no_metadata_survives_in_the_stored_images(client, db, tech_headers, fmt):
    exif = Image.Exif()
    exif[0x010E] = "SECRET description"
    exif.get_ifd(0x8825)[1] = "SECRET gps"
    options = {"exif": exif, "icc_profile": b"SECRET" * 30}
    if fmt == "PNG":
        info = PngInfo()
        info.add_text("comment", "SECRET text")
        options["pnginfo"] = info
    else:
        options["xmp"] = b"<x>SECRET</x>"
    if fmt == "JPEG":
        options["comment"] = b"SECRET comment"
    data = image_bytes((640, 480), fmt, **options)
    assert b"SECRET" in data or fmt == "PNG"

    assert upload(client, tech_headers, data=data).status_code == 201
    stored = [bytes(image["data"]) for image in db.images.find()]
    assert len(stored) == 2
    for image in stored:
        assert b"SECRET" not in image
        assert set(Image.open(io.BytesIO(image)).info) <= {"jfif", "jfif_version", "jfif_unit", "jfif_density"}


def test_stored_images_have_a_maximum_size(client, db, tech_headers):
    # Noise is what JPEG compresses worst.
    noise = io.BytesIO()
    Image.effect_noise((2400, 2400), 200).convert("RGB").save(noise, format="JPEG", quality=90)
    analysis = upload(client, tech_headers, data=noise.getvalue()).json()

    sizes = {image["_id"]: len(image["data"]) for image in db.images.find()}
    assert sizes[analysis["photoId"]] <= 300_000
    assert sizes[analysis["thumbnailId"]] <= 30_000
    photo = Image.open(io.BytesIO(client.get(f"/api/images/{analysis['photoId']}").content))
    assert list(photo.size) == analysis["imageSize"]


def test_images_are_cached_no_longer_than_they_live(client, db, tech_headers):
    photo_id = upload(client, tech_headers).json()["photoId"]
    url = f"/api/images/{photo_id}"

    def cache_control() -> tuple[str, int]:
        value = client.get(url).headers["Cache-Control"]
        return value.split(",")[0], int(value.split("max-age=")[1].split(",")[0])

    scope, max_age = cache_control()
    assert scope == "private"
    assert 3500 < max_age <= 3600
    db.images.update_many({}, {"$unset": {"expires_at": ""}})
    assert cache_control() == ("private", 24 * 3600)


def test_joints_are_reported_apart_from_damage(client, tech_headers, pipeline):
    pipeline.detections = [("Joint", 0.9, (0, 0, 0.5, 0.5)), ("Healthy", 0.9, (0, 0, 1, 1))]
    analysis = upload(client, tech_headers).json()
    assert (analysis["verdict"], analysis["primary"]["severity"]) == ("joint", "low")


def test_most_severe_detection_becomes_the_primary_defect(client, tech_headers, pipeline):
    pipeline.detections = [
        ("Joint", 0.95, (0, 0, 0.1, 0.1)),
        ("SSquats", 0.50, (0, 0, 0.2, 0.2)),
        ("Squats", 0.40, (0.5, 0.5, 0.9, 0.9)),
    ]
    assert upload(client, tech_headers).json()["primary"]["label"] == "Squats"


def test_healthy_image_cannot_be_saved_as_a_defect(client, tech_headers, pipeline):
    pipeline.detections = [("Healthy", 0.88, (0, 0, 1, 1))]
    analysis = upload(client, tech_headers).json()
    assert analysis["verdict"] == "healthy"

    response = client.post(
        "/api/defects", headers=tech_headers, json={"analysisId": analysis["id"], "location": LOCATION}
    )
    assert response.status_code == 409


def test_nothing_found_verdict(client, tech_headers, pipeline):
    pipeline.detections = []
    assert upload(client, tech_headers).json()["verdict"] == "nothing_found"


@pytest.mark.parametrize("data", [b"not an image", b"", image_bytes(fmt="GIF")])
def test_non_images_are_rejected(client, tech_headers, data):
    assert upload(client, tech_headers, data=data).status_code == 415


def test_photos_of_impossible_size_are_rejected(client, tech_headers):
    response = upload(client, tech_headers, data=image_bytes((6000, 3)))
    assert response.status_code == 422
    assert "64 pixels" in response.json()["detail"]


def test_missing_models_give_503(client, tech_headers):
    client.app.state.pipeline = None
    assert upload(client, tech_headers).status_code == 503


def test_full_maintenance_workflow(client, db, tech_headers):
    defect = save_defect(client, tech_headers, description="Seen during morning inspection")
    assert defect["type"] == "Squats"
    assert defect["status"] == "pending"
    assert defect["location"]["trackId"] == "DZ-01"
    assert defect["isDemo"] is False and defect["expiresAt"] is None
    assert db.analyses.count_documents({}) == 0, "the analysis is consumed once saved"
    assert db.images.count_documents({"expires_at": {"$exists": True}}) == 0, "saved images are kept"

    listed = client.get("/api/defects", headers=tech_headers).json()
    assert [d["id"] for d in listed["items"]] == [defect["id"]]
    assert listed["total"] == 1

    updated = client.patch(
        f"/api/defects/{defect['id']}",
        headers=tech_headers,
        json={"status": "scheduled", "assignedTo": "Team B", "severity": "critical"},
    ).json()
    assert updated["status"] == "scheduled"
    assert updated["severity"] == "critical"
    assert [h["event"] for h in updated["history"]] == ["status", "status", "severity", "team"]

    noted = client.post(f"/api/defects/{defect['id']}/notes", headers=tech_headers, json={"text": "Bring grinder"})
    assert noted.json()["notes"][0]["text"] == "Bring grinder"

    report = client.post(
        "/api/reports",
        headers=tech_headers,
        json={
            "defectId": defect["id"],
            "title": "Grinding done",
            "technician": "Tech One",
            "action": "Ground the head",
        },
    )
    assert report.status_code == 201
    resolved = client.get(f"/api/defects/{defect['id']}", headers=tech_headers).json()
    assert resolved["status"] == "resolved"
    assert resolved["history"][-1]["status"] == "resolved"
    assert resolved["resolvedAt"] == resolved["history"][-1]["changedAt"]
    assert len(client.get(f"/api/reports?defectId={defect['id']}", headers=tech_headers).json()) == 1


def test_list_filters(client, tech_headers, pipeline):
    save_defect(client, tech_headers)
    pipeline.detections = [("Joint", 0.9, (0, 0, 0.5, 0.5))]
    save_defect(client, tech_headers)

    def total(query: str) -> int:
        page = client.get(f"/api/defects?{query}", headers=tech_headers).json()
        assert len(page["items"]) == page["total"]
        return page["total"]

    assert total("") == 2
    assert total("type=Joint") == 1
    assert total("severity=high") == 1
    assert total("status=resolved") == 0


def test_pages_cover_every_defect_once_newest_first(client, db, tech_headers):
    ids = [save_defect(client, tech_headers)["id"] for _ in range(5)]
    # Same moment for all: only the id is left to order them.
    db.defects.update_many({}, {"$set": {"detected_at": utcnow()}})
    pages = [client.get(f"/api/defects?limit=2&offset={o}", headers=tech_headers).json() for o in (0, 2, 4)]
    assert [d["id"] for page in pages for d in page["items"]] == sorted(ids, reverse=True)
    assert {page["total"] for page in pages} == {5}
    assert client.get("/api/defects?limit=501", headers=tech_headers).status_code == 422


@pytest.mark.parametrize(
    ("path", "allowed"),
    [
        (["scheduled", "in-progress", "scheduled", "resolved", "pending"], True),
        (["in-progress", "pending"], False),
        (["resolved", "scheduled"], False),
    ],
)
def test_status_follows_the_allowed_steps(client, tech_headers, path, allowed):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    responses = [client.patch(url, headers=tech_headers, json={"status": step}) for step in path]
    assert responses[-1].status_code == (200 if allowed else 409)
    assert all(r.status_code == 200 for r in responses[:-1])
    defect = client.get(url, headers=tech_headers).json()
    assert defect["status"] == (path[-1] if allowed else path[-2])
    assert (defect["resolvedAt"] is not None) == (defect["status"] == "resolved")
    assert len(defect["history"]) == 1 + len(path) - (not allowed)


@pytest.mark.parametrize(
    ("colleague", "mine", "seen"),
    [
        ({"status": "in-progress"}, {"status": "scheduled"}, {"status": "pending"}),
        ({"severity": "critical"}, {"severity": "low"}, {"severity": "high"}),
        ({"assignedTo": "Team A"}, {"assignedTo": "Team B"}, {"assignedTo": None}),
        ({"scheduledFor": "2099-01-05T12:00:00Z"}, {"scheduledFor": "2099-02-01T12:00:00Z"}, {"scheduledFor": None}),
        ({"location": {"lat": 36.1, "lng": 5.4}}, {"location": {"lat": 35.2, "lng": -0.6}}, {"location": LOCATION}),
    ],
)
def test_a_change_made_on_an_old_screen_does_not_undo_a_colleagues(
    client, tech_headers, admin_headers, colleague, mine, seen
):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    after_colleague = client.patch(url, headers=admin_headers, json=colleague).json()

    refused = client.patch(url, headers=tech_headers, json={**mine, "seen": seen})
    assert refused.status_code == 409
    assert client.get(url, headers=tech_headers).json() == after_colleague

    now = {field: after_colleague[field] for field in seen}
    assert client.patch(url, headers=tech_headers, json={**mine, "seen": now}).status_code == 200


def test_changes_that_do_not_collide_are_accepted(client, tech_headers, admin_headers):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    client.patch(url, headers=admin_headers, json={"status": "scheduled", "scheduledFor": "2099-01-05T08:30:00Z"})

    # Another field, the same wish, and the same day at another time.
    for change, seen in (
        ({"assignedTo": "Team B"}, {"assignedTo": None, "status": "pending"}),
        ({"status": "scheduled"}, {"status": "pending"}),
        ({"scheduledFor": "2099-01-09T12:00:00Z"}, {"scheduledFor": "2099-01-05T12:00:00Z"}),
    ):
        assert client.patch(url, headers=tech_headers, json={**change, "seen": seen}).status_code == 200


def test_repeating_the_current_status_changes_nothing(client, tech_headers):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    updated = client.patch(url, headers=tech_headers, json={"status": "pending", "assignedTo": " Team B "}).json()
    assert [entry["event"] for entry in updated["history"]] == ["status", "team"]
    assert updated["assignedTo"] == "Team B"
    assert client.patch(url, headers=tech_headers, json={"assignedTo": ""}).json()["assignedTo"] is None


def test_a_wrong_place_can_be_corrected_and_the_old_one_is_kept(client, tech_headers, admin_headers):
    defect = save_defect(client, tech_headers)
    url = f"/api/defects/{defect['id']}"
    place = {"lat": 35.69, "lng": -0.64, "trackId": " Line 2 ", "kmMarker": None}

    updated = client.patch(url, headers=admin_headers, json={"location": place, "seen": {"location": LOCATION}}).json()
    assert updated["location"] == {**place, "trackId": "Line 2"}
    assert updated["status"] == "pending"
    first, correction = updated["history"]
    assert (first["event"], first["previousLocation"]) == ("status", None)
    assert (correction["event"], correction["previousLocation"]) == ("place", LOCATION)
    assert correction["changedBy"] == "Admin"
    listed = client.get("/api/defects", headers=tech_headers).json()["items"][0]
    assert listed["location"] == updated["location"]

    # The same place again, or no place, is not a correction.
    for same in (updated["location"], None):
        again = client.patch(url, headers=tech_headers, json={"location": same}).json()
        assert again == updated


def test_a_place_without_a_line_clears_the_old_line(client, tech_headers):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    updated = client.patch(url, headers=tech_headers, json={"location": {"lat": 35.69, "lng": -0.64}}).json()
    assert updated["location"] == {"lat": 35.69, "lng": -0.64, "trackId": "", "kmMarker": None}
    assert client.patch(url, headers=tech_headers, json={"location": {"lat": 95, "lng": 0}}).status_code == 422


def test_status_and_place_in_one_change_are_two_lines_of_history(client, tech_headers):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    change = {"status": "scheduled", "location": {"lat": 35.69, "lng": -0.64}}
    history = client.patch(url, headers=tech_headers, json=change).json()["history"]
    assert [(entry["event"], entry["status"]) for entry in history[1:]] == [
        ("status", "scheduled"),
        ("place", "scheduled"),
    ]


def test_the_history_says_who_changed_the_severity_the_team_and_the_date(client, tech_headers, admin_headers):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    first, second = "2099-01-05T12:00:00Z", "2099-02-01T12:00:00Z"
    client.patch(url, headers=tech_headers, json={"severity": "critical", "assignedTo": "Team A"})
    client.patch(url, headers=admin_headers, json={"status": "scheduled", "scheduledFor": first})
    client.patch(url, headers=tech_headers, json={"scheduledFor": second})
    client.patch(url, headers=admin_headers, json={"scheduledFor": None, "assignedTo": ""})

    history = client.get(url, headers=tech_headers).json()["history"][1:]
    assert [(e["event"], e["previousValue"], e["newValue"], e["status"], e["changedBy"]) for e in history] == [
        ("severity", "high", "critical", "pending", "Tech One"),
        ("team", None, "Team A", "pending", "Tech One"),
        ("status", None, None, "scheduled", "Admin"),
        ("date", None, "2099-01-05T12:00:00+00:00", "scheduled", "Admin"),
        ("date", "2099-01-05T12:00:00+00:00", "2099-02-01T12:00:00+00:00", "scheduled", "Tech One"),
        ("team", "Team A", None, "scheduled", "Admin"),
        ("date", "2099-02-01T12:00:00+00:00", None, "scheduled", "Admin"),
    ]


def test_values_that_stay_the_same_are_not_in_the_history(client, tech_headers):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    planned = {"severity": "low", "assignedTo": "Team A", "scheduledFor": "2099-01-05T12:00:00Z"}
    changed = client.patch(url, headers=tech_headers, json=planned).json()
    assert len(changed["history"]) == 4
    again = client.patch(url, headers=tech_headers, json=planned | {"scheduledFor": "2099-01-05T08:00:00Z"}).json()
    assert again["history"] == changed["history"]


def test_a_repair_is_not_planned_for_the_past(client, db, tech_headers):
    defect = save_defect(client, tech_headers)
    url = f"/api/defects/{defect['id']}"

    def plan(days: int):
        day = (utcnow() + timedelta(days=days)).date()
        return client.patch(url, headers=tech_headers, json={"scheduledFor": f"{day}T12:00:00Z"})

    refused = plan(-2)
    assert refused.status_code == 422
    assert "in the past" in refused.json()["detail"]
    assert client.get(url, headers=tech_headers).json() == defect
    assert plan(0).status_code == 200

    # A repair that is late keeps its date while something else is changed.
    late = utcnow() - timedelta(days=9)
    db.defects.update_one({}, {"$set": {"scheduled_for": late}})
    same = client.patch(
        url, headers=tech_headers, json={"scheduledFor": f"{late.date()}T12:00:00Z", "assignedTo": "Team A"}
    )
    assert same.status_code == 200


def test_the_history_has_an_end(client, tech_headers):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    move = [client.patch(url, headers=tech_headers, json={"location": {"lat": n / 4, "lng": 1}}) for n in range(200)]
    assert [response.status_code for response in move] == [200] * 199 + [409]
    assert "too many" in move[-1].json()["detail"]


def test_a_false_alarm_is_closed_but_not_resolved(client, tech_headers):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    closed = client.patch(url, headers=tech_headers, json={"status": "false-alarm"}).json()
    assert (closed["status"], closed["resolvedAt"], closed["type"]) == ("false-alarm", None, "Squats")
    assert client.get("/api/defects?status=resolved", headers=tech_headers).json()["total"] == 0
    assert client.get("/api/defects?status=false-alarm", headers=tech_headers).json()["total"] == 1

    # There was nothing to repair, so nothing can be resolved.
    report = {"defectId": closed["id"], "title": "Repair", "technician": "Team A"}
    assert client.post("/api/reports", headers=tech_headers, json=report).status_code == 409
    assert client.patch(url, headers=tech_headers, json={"status": "pending"}).json()["status"] == "pending"


@pytest.mark.parametrize(
    "found",
    [[], [("Healthy", 0.9, (0, 0, 1, 1))], [("Joint", 0.8, (0.1, 0.1, 0.2, 0.2))]],
    ids=["none", "healthy", "joint"],
)
def test_damage_the_model_missed_can_be_reported(client, tech_headers, pipeline, found):
    pipeline.detections = found
    defect = save_defect(client, tech_headers, missed=["SSquats"])
    assert (defect["type"], defect["displayName"], defect["severity"]) == ("SSquats", "Squat cluster", "medium")
    assert (defect["foundBy"], defect["confidence"], defect["detectionIndex"]) == ("person", None, None)
    assert [d["label"] for d in defect["detections"]] == [label for label, *_ in found], "what the model said is kept"


def test_only_damage_can_be_missed(client, db, tech_headers):
    body = {"analysisId": upload(client, tech_headers).json()["id"], "location": LOCATION}
    for not_damage in ("Joint", "Healthy", "Crack"):
        wrong = client.post("/api/defects", headers=tech_headers, json={**body, "missed": [not_damage]})
        assert wrong.status_code == 422
    assert db.defects.count_documents({}) == 0


SEVERAL = [
    ("SSquats", 0.8, (0.1, 0.0, 0.8, 1.0)),
    ("Squats", 0.6, (0.2, 0.1, 0.4, 0.3)),
    ("Squats", 0.6, (0.2, 0.7, 0.4, 0.9)),  # the same score, so only its position tells it apart
    ("Healthy", 0.3, (0, 0, 1, 1)),
]


def test_one_photo_gives_several_defects(client, db, tech_headers, pipeline):
    pipeline.detections = SEVERAL
    main = save_defect(client, tech_headers, detections=[0, 2, 1, 2], missed=["SSquats"], description="Near the bridge")
    assert (main["type"], main["detectionIndex"]) == ("Squats", 2), "the most urgent one is the answer"
    assert db.defects.count_documents({}) == 4, "each once"

    every = [main, *(client.get(f"/api/defects/{o['id']}", headers=tech_headers).json() for o in main["samePhoto"])]
    kinds = {(d["type"], d["detectionIndex"], d["foundBy"], d["severity"]) for d in every}
    assert kinds == {
        ("SSquats", 0, "model", "medium"),
        ("Squats", 1, "model", "high"),
        ("Squats", 2, "model", "high"),
        ("SSquats", None, "person", "medium"),
    }
    for defect in every:
        assert (defect["photoId"], defect["location"]) == (main["photoId"], main["location"])
        assert (defect["description"], len(defect["detections"])) == ("Near the bridge", 4)
        # Every one of them names the three others.
        assert {defect["id"], *(other["id"] for other in defect["samePhoto"])} == {d["id"] for d in every}


def test_defects_of_one_photo_are_repaired_one_by_one(client, tech_headers, pipeline):
    pipeline.detections = SEVERAL
    main = save_defect(client, tech_headers, detections=[0, 1])
    url = f"/api/defects/{main['id']}"
    changed = client.patch(url, headers=tech_headers, json={"status": "resolved", "severity": "low"}).json()
    assert [(o["displayName"], o["severity"], o["status"]) for o in changed["samePhoto"]] == [
        ("Squat cluster", "medium", "pending")
    ]
    other = client.get(f"/api/defects/{changed['samePhoto'][0]['id']}", headers=tech_headers).json()
    assert (other["status"], len(other["history"])) == ("pending", 1)
    assert [(o["severity"], o["status"]) for o in other["samePhoto"]] == [("low", "resolved")]


def test_the_photo_stays_until_its_last_defect_is_deleted(client, db, admin_headers, pipeline):
    pipeline.detections = SEVERAL
    main = save_defect(client, admin_headers, detections=[0, 1])
    other = main["samePhoto"][0]["id"]
    assert client.delete(f"/api/defects/{main['id']}", headers=admin_headers).status_code == 204
    assert db.images.count_documents({}) == 2
    assert client.get(f"/api/defects/{other}", headers=admin_headers).json()["samePhoto"] == []
    assert client.delete(f"/api/defects/{other}", headers=admin_headers).status_code == 204
    assert db.images.count_documents({}) == 0


def test_the_main_finding_is_saved_when_none_is_named(client, db, tech_headers, pipeline):
    pipeline.detections = SEVERAL
    assert save_defect(client, tech_headers)["detectionIndex"] == 1
    assert db.defects.count_documents({}) == 1


@pytest.mark.parametrize("choice, status", [([4], 422), ([-1], 422), ([3], 409), ([1, 3], 409)])
def test_only_findings_of_this_photo_can_be_saved(client, db, tech_headers, pipeline, choice, status):
    pipeline.detections = SEVERAL
    body = {"analysisId": upload(client, tech_headers).json()["id"], "location": LOCATION, "detections": choice}
    assert client.post("/api/defects", headers=tech_headers, json=body).status_code == status
    assert db.defects.count_documents({}) == 0, "all of them or none"


def test_another_finding_can_be_saved_later(client, db, tech_headers, pipeline):
    pipeline.detections = SEVERAL
    body = {"analysisId": upload(client, tech_headers).json()["id"], "location": LOCATION}
    first = client.post("/api/defects", headers=tech_headers, json={**body, "detections": [1]}).json()
    later = client.post("/api/defects", headers=tech_headers, json={**body, "detections": [0, 1]})
    assert later.status_code == 201
    assert later.json()["id"] == first["id"], "the one that was there is not made again"
    assert [other["displayName"] for other in later.json()["samePhoto"]] == ["Squat cluster"]
    assert db.defects.count_documents({}) == 2


def test_saving_several_goes_on_where_it_stopped(client, db, tech_headers, pipeline, monkeypatch):
    pipeline.detections = SEVERAL
    body = {"analysisId": upload(client, tech_headers).json()["id"], "location": LOCATION, "detections": [0, 1, 2]}
    collection, calls = type(db.defects), []
    insert = collection.insert_one

    def stop_at_second(self, document, *args, **kwargs):
        calls.append(document)
        if len(calls) == 2:
            raise RuntimeError("power cut")
        return insert(self, document, *args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(collection, "insert_one", stop_at_second)
        assert client.post("/api/defects", headers=tech_headers, json=body).status_code == 500
    assert db.defects.count_documents({}) == 1
    assert client.post("/api/defects", headers=tech_headers, json=body).status_code == 201
    assert client.post("/api/defects", headers=tech_headers, json=body).status_code == 200
    assert db.defects.count_documents({}) == 3


def test_saving_twice_returns_the_same_defect(client, db, tech_headers):
    body = {"analysisId": upload(client, tech_headers).json()["id"], "location": LOCATION}
    first = client.post("/api/defects", headers=tech_headers, json=body)
    second = client.post("/api/defects", headers=tech_headers, json=body)
    assert (first.status_code, second.status_code) == (201, 200)
    assert first.json() == second.json()
    assert db.defects.count_documents({}) == 1


@needs_mongo
def test_saving_twice_at_the_same_moment_returns_the_same_defect(client, db, tech_headers):
    for _ in range(5):
        body = {"analysisId": upload(client, tech_headers).json()["id"], "location": LOCATION, "missed": ["SSquats"]}
        body["detections"] = [0]
        with ThreadPoolExecutor(6) as pool:
            jobs = [pool.submit(client.post, "/api/defects", headers=tech_headers, json=body) for _ in range(6)]
            responses = [job.result() for job in jobs]
        # Two requests can each make one of the two defects.
        assert {r.status_code for r in responses} <= {200, 201}
        assert len({r.json()["id"] for r in responses}) == 1
        assert all(len(r.json()["samePhoto"]) == 1 for r in responses)
    assert db.defects.count_documents({}) == 10


def test_a_crash_while_saving_loses_nothing(client, db, app, tech_headers, monkeypatch):
    analysis = upload(client, tech_headers).json()
    body = {"analysisId": analysis["id"], "location": LOCATION}

    def crash(*_, **__):
        raise RuntimeError("power cut")

    # After the defect was written, but before the analysis was removed.
    with monkeypatch.context() as patch:
        patch.setattr(type(db.analyses), "delete_one", crash)
        assert client.post("/api/defects", headers=tech_headers, json=body).status_code == 500

    assert db.images.count_documents({"expires_at": {"$exists": True}}) == 0
    assert client.post("/api/defects", headers=tech_headers, json=body).status_code == 200
    assert db.defects.count_documents({}) == 1


def test_analysis_belongs_to_its_author(client, tech_headers, admin_headers):
    analysis = upload(client, tech_headers).json()
    response = client.post(
        "/api/defects", headers=admin_headers, json={"analysisId": analysis["id"], "location": LOCATION}
    )
    assert response.status_code == 404


def test_expired_analysis_cannot_be_saved(client, db, tech_headers):
    analysis = upload(client, tech_headers).json()
    db.analyses.update_one({"_id": analysis["id"]}, {"$set": {"expires_at": utcnow() - timedelta(minutes=1)}})
    response = client.post(
        "/api/defects", headers=tech_headers, json={"analysisId": analysis["id"], "location": LOCATION}
    )
    assert response.status_code == 404


@pytest.mark.parametrize("latitude", ["120", "NaN", "Infinity", "-Infinity", "null", '"north"'])
def test_invalid_locations_are_rejected(client, tech_headers, latitude):
    analysis = upload(client, tech_headers).json()
    # Written by hand: Python and the server both accept NaN in JSON, the test client refuses to send it.
    body = f'{{"analysisId": "{analysis["id"]}", "location": {{"lat": {latitude}, "lng": 3}}}}'
    headers = tech_headers | {"Content-Type": "application/json"}
    response = client.post("/api/defects", headers=headers, content=body)
    assert response.status_code == 422
    assert response.json()["detail"].startswith("location.lat: ")


def test_dates_that_do_not_fit_the_calendar_are_rejected(client, tech_headers):
    url = f"/api/defects/{save_defect(client, tech_headers)['id']}"
    response = client.patch(url, headers=tech_headers, json={"scheduledFor": "0001-01-01T00:00:00+14:00"})
    assert response.status_code == 422
    planned = client.patch(url, headers=tech_headers, json={"scheduledFor": "2099-01-05T10:00:00+01:00"}).json()
    assert datetime.fromisoformat(planned["scheduledFor"]) == datetime.fromisoformat("2099-01-05T09:00:00Z")


def test_a_defect_keeps_when_its_photo_was_taken_apart_from_when_it_was_saved(client, tech_headers):
    saved = save_defect(client, tech_headers, photoTakenAt="2026-01-05T14:30:00+01:00")
    assert saved["photoTakenAt"] == "2026-01-05T13:30:00Z"
    assert saved["detectedAt"] > saved["photoTakenAt"], "an old photo is still new here"
    assert client.get("/api/defects", headers=tech_headers).json()["items"][0]["photoTakenAt"] == saved["photoTakenAt"]


def test_the_date_of_a_photo_is_optional(client, db, tech_headers):
    defect_id = save_defect(client, tech_headers)["id"]
    # Like a record from before photos had a date.
    db.defects.update_one({"_id": object_id(defect_id)}, {"$unset": {"photo_taken_at": ""}})
    assert client.get(f"/api/defects/{defect_id}", headers=tech_headers).json()["photoTakenAt"] is None


def test_a_defect_remembers_that_its_photo_was_poor(client, db, pipeline, tech_headers):
    pipeline.photo_problems = ["noisy", "dark"]
    assert upload(client, tech_headers).json()["photoProblems"] == ["noisy", "dark"]
    saved = save_defect(client, tech_headers)
    assert saved["photoProblems"] == ["noisy", "dark"]
    # Like a record from before photos were checked.
    db.defects.update_one({"_id": object_id(saved["id"])}, {"$unset": {"photo_problems": ""}})
    assert client.get(f"/api/defects/{saved['id']}", headers=tech_headers).json()["photoProblems"] == []


@pytest.mark.parametrize("days, accepted", [(-1, True), (0.5, True), (2, False), (-40 * 365, False)])
def test_a_photo_is_not_from_the_future_or_from_a_clock_that_was_never_set(client, db, tech_headers, days, accepted):
    analysis = upload(client, tech_headers).json()
    taken = (utcnow() + timedelta(days=days)).isoformat()
    body = {"analysisId": analysis["id"], "location": LOCATION, "photoTakenAt": taken}
    response = client.post("/api/defects", headers=tech_headers, json=body)
    assert response.status_code == (201 if accepted else 422)
    # Refused before anything is written, so it can be put right and saved.
    assert db.defects.count_documents({}) == int(accepted)


def test_only_admins_delete_staff_defects_and_everything_linked_goes(client, db, tech_headers, admin_headers):
    defect = save_defect(client, tech_headers)
    client.post(
        "/api/reports",
        headers=tech_headers,
        json={"defectId": defect["id"], "title": "t", "technician": "x", "markResolved": False},
    )
    assert client.delete(f"/api/defects/{defect['id']}", headers=tech_headers).status_code == 403
    assert client.delete(f"/api/defects/{defect['id']}", headers=admin_headers).status_code == 204
    assert db.defects.count_documents({}) == 0
    assert db.reports.count_documents({}) == 0
    assert db.images.count_documents({}) == 0


def test_demo_records_expire(client, db):
    visitor = demo_headers(client)
    own = save_defect(client, visitor)
    assert own["isDemo"] is True
    assert utcnow() < datetime.fromisoformat(own["expiresAt"]) <= utcnow() + timedelta(hours=24)
    assert db.images.count_documents({"expires_at": {"$exists": True}}) == 2
    # The session lasts as long as the record.
    token = jwt.decode(visitor["Authorization"].split()[1], options={"verify_signature": False})
    assert token["exp"] >= (utcnow() + timedelta(hours=23, minutes=59)).timestamp()


@pytest.mark.parametrize(("image_id", "expected"), [("0" * 32, 404), ("not-hex", 422), ("../etc", 404)])
def test_image_ids_are_validated(client, image_id, expected):
    assert client.get(f"/api/images/{image_id}").status_code == expected


@needs_mongo
def test_the_index_of_an_older_version_gives_way(client, db, tech_headers, pipeline):
    db.defects.drop_indexes()
    db.defects.create_index("analysis_id", unique=True)  # one defect for each photo
    ensure_indexes(db)
    pipeline.detections = SEVERAL
    assert len(save_defect(client, tech_headers, detections=[0, 1, 2])["samePhoto"]) == 2
