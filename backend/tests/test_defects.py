from datetime import timedelta

import pytest

from app.db import utcnow
from tests.conftest import LOCATION, demo_headers, image_bytes, save_defect, upload


def test_analysis_returns_detections_and_public_images(client, tech_headers, pipeline):
    response = upload(client, tech_headers, railCrop="never")

    assert response.status_code == 201
    analysis = response.json()
    assert analysis["verdict"] == "defect"
    assert analysis["primary"]["label"] == "Squats"
    assert analysis["primary"]["severity"] == "high"
    assert pipeline.calls == ["never"]
    for key in ("originalImageId", "roiImageId", "annotatedImageId"):
        image = client.get(f"/api/images/{analysis[key]}")
        assert image.status_code == 200
        assert image.headers["content-type"] == "image/jpeg"


def test_most_severe_detection_becomes_the_primary_defect(client, tech_headers, pipeline):
    pipeline.detections = [
        ("Joint", 0.95, (0, 0, 10, 10)),
        ("SSquats", 0.50, (0, 0, 20, 20)),
        ("Squats", 0.40, (5, 5, 9, 9)),
    ]
    assert upload(client, tech_headers).json()["primary"]["label"] == "Squats"


def test_healthy_image_cannot_be_saved_as_a_defect(client, tech_headers, pipeline):
    pipeline.detections = [("Healthy", 0.88, (0, 0, 96, 64))]
    analysis = upload(client, tech_headers).json()
    assert analysis["verdict"] == "healthy"

    response = client.post(
        "/api/defects", headers=tech_headers, json={"analysisId": analysis["id"], "location": LOCATION}
    )
    assert response.status_code == 409


def test_nothing_found_verdict(client, tech_headers, pipeline):
    pipeline.detections = []
    assert upload(client, tech_headers).json()["verdict"] == "nothing_found"


@pytest.mark.parametrize("data", [b"not an image", b""])
def test_non_images_are_rejected(client, tech_headers, data):
    assert upload(client, tech_headers, data=data).status_code == 415


def test_oversized_upload_is_rejected(client, tech_headers, settings):
    settings.max_upload_mb = 1
    assert upload(client, tech_headers, data=b"0" * (1024 * 1024 + 10)).status_code == 413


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
    assert [d["id"] for d in listed] == [defect["id"]]

    updated = client.patch(
        f"/api/defects/{defect['id']}",
        headers=tech_headers,
        json={"status": "scheduled", "assignedTo": "Team B", "severity": "critical"},
    ).json()
    assert updated["status"] == "scheduled"
    assert updated["severity"] == "critical"
    assert [h["status"] for h in updated["history"]] == ["pending", "scheduled"]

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
    assert len(client.get(f"/api/reports?defectId={defect['id']}", headers=tech_headers).json()) == 1


def test_list_filters(client, tech_headers, pipeline):
    save_defect(client, tech_headers)
    pipeline.detections = [("Joint", 0.9, (0, 0, 5, 5))]
    save_defect(client, tech_headers)

    assert len(client.get("/api/defects?type=Joint", headers=tech_headers).json()) == 1
    assert len(client.get("/api/defects?severity=high", headers=tech_headers).json()) == 1
    assert len(client.get("/api/defects?status=resolved", headers=tech_headers).json()) == 0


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


def test_invalid_location_is_rejected(client, tech_headers):
    analysis = upload(client, tech_headers).json()
    response = client.post(
        "/api/defects", headers=tech_headers, json={"analysisId": analysis["id"], "location": {"lat": 120, "lng": 3}}
    )
    assert response.status_code == 422


def test_only_admins_delete_defects_and_everything_linked_goes(client, db, tech_headers, admin_headers):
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


def test_demo_defects_expire_and_are_sandboxed(client, tech_headers):
    staff_defect = save_defect(client, tech_headers)
    visitor = demo_headers(client)

    own = save_defect(client, visitor)
    me = client.get("/api/auth/me", headers=visitor).json()
    assert own["createdById"] == me["id"]
    assert own["isDemo"] is True
    assert own["expiresAt"] is not None
    assert client.patch(f"/api/defects/{own['id']}", headers=visitor, json={"status": "scheduled"}).status_code == 200

    blocked = client.patch(f"/api/defects/{staff_defect['id']}", headers=visitor, json={"status": "resolved"})
    assert blocked.status_code == 403
    report = client.post(
        "/api/reports", headers=visitor, json={"defectId": staff_defect["id"], "title": "t", "technician": "x"}
    )
    assert report.status_code == 403
    assert client.delete(f"/api/defects/{own['id']}", headers=visitor).status_code == 403

    other_visitor = demo_headers(client)
    response = client.patch(f"/api/defects/{own['id']}", headers=other_visitor, json={"status": "resolved"})
    assert response.status_code == 403


def test_demo_analyses_are_rate_limited(client):
    visitor = demo_headers(client)
    for _ in range(3):
        assert upload(client, visitor).status_code == 201
    assert upload(client, visitor).status_code == 429


@pytest.mark.parametrize(("image_id", "expected"), [("0" * 32, 404), ("not-hex", 422), ("../etc", 404)])
def test_image_ids_are_validated(client, image_id, expected):
    assert client.get(f"/api/images/{image_id}").status_code == expected


def test_jpeg_with_exif_rotation_is_accepted(client, tech_headers):
    assert upload(client, tech_headers, data=image_bytes(fmt="JPEG")).status_code == 201
