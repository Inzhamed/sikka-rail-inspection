import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from app.db import utcnow
from app.defect_classes import CLASS_INFO
from app.routers.defects import TRANSITIONS
from app.samples import RECORDS, SAMPLES_DIR, build_samples, load_manifest
from app.schemas import defect_detail
from app.seed import LEASE, refresh_samples, remove_samples
from tests.conftest import demo_headers, needs_mongo, save_defect

PUBLIC_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public" / "samples"
POINTS = json.loads((SAMPLES_DIR.parent / "dz_rail_points.json").read_text(encoding="utf-8"))["points"]
TODAY = datetime(2027, 3, 1, tzinfo=UTC)


def built(today: datetime = TODAY):
    manifest = load_manifest()
    return build_samples(today, manifest, {key: (f"{key}-photo", f"{key}-thumb") for key in manifest})


def test_sample_records_tell_a_consistent_story():
    defects, reports = built()
    reports_by_defect = {report["defect_id"]: report for report in reports}
    assert {d["status"] for d in defects} == set(TRANSITIONS) - {"false-alarm"}, "every step of a repair"
    for defect in defects:
        info = CLASS_INFO[defect["type"]]
        assert info["severity"], "a healthy rail is not a record"
        assert defect["severity"] in (info["severity"], "critical")
        assert [defect["location"]["lat"], defect["location"]["lng"]] in POINTS

        raised = [e for e in defect["history"] if e.get("event") == "severity"]
        assert [(e["previous_value"], e["new_value"]) for e in raised] == (
            [(info["severity"], defect["severity"])] if defect["severity"] != info["severity"] else []
        ), "a severity that is not the one of the class says who changed it"
        steps = [entry["status"] for entry in defect["history"] if entry not in raised]
        assert steps[0] == "pending" and steps[-1] == defect["status"]
        assert all(new in TRANSITIONS[old] for old, new in zip(steps, steps[1:], strict=False))
        times = [entry["changed_at"] for entry in defect["history"]]
        assert times == sorted(times) and times[0] == defect["detected_at"] and times[-1] < TODAY
        assert all(defect["detected_at"] < note["created_at"] < TODAY for note in defect["notes"])
        assert (defect["scheduled_for"] is not None) == (defect["status"] == "scheduled")

        report = reports_by_defect.pop(str(defect["_id"]), None)
        assert (report is not None) == (defect["status"] == "resolved")
        texts = [defect["description"], *(n["text"] for n in defect["notes"]), *([report["title"]] if report else [])]
        assert all(text.startswith("Sample ") for text in texts)
    assert not reports_by_defect


def test_the_same_photo_has_the_same_severity_everywhere():
    severities = {}
    for defect in built()[0]:
        severities.setdefault(defect["photo_id"], set()).add(defect["severity"])
    assert all(len(found) == 1 for found in severities.values()), severities


@pytest.mark.skipif(not PUBLIC_DIR.is_dir(), reason="the frontend folder is not here")
def test_the_website_ships_the_same_records_as_the_server():
    demo = json.loads((PUBLIC_DIR / "demo.json").read_text(encoding="utf-8"))
    anchor = datetime.fromisoformat(demo["anchor"])
    defects, reports = built(anchor)
    expected = [defect_detail(d, can_edit=False).model_dump(mode="json", by_alias=True) for d in defects]
    for ours, shipped in zip(expected, demo["defects"], strict=True):
        assert shipped["photoId"].startswith("static:")
        assert (PUBLIC_DIR / shipped["thumbnailId"].removeprefix("static:")).is_file()
        assert ours | {"photoId": 0, "thumbnailId": 0} == shipped | {"photoId": 0, "thumbnailId": 0}
    assert [str(r["_id"]) for r in reports] == [r["id"] for r in demo["reports"]]
    assert (PUBLIC_DIR / "manifest.json").read_bytes() == (SAMPLES_DIR / "manifest.json").read_bytes()


def test_records_move_with_the_day_and_keep_their_ids(db):
    assert refresh_samples(db, now=TODAY + timedelta(hours=1))
    before = {d["_id"]: d["detected_at"] for d in db.defects.find()}
    assert len(before) == len(RECORDS)
    assert db.images.count_documents({}) == 16

    assert not refresh_samples(db, now=TODAY + timedelta(hours=23)), "once a day is enough"
    assert refresh_samples(db, now=TODAY + timedelta(days=3))
    after = {d["_id"]: d["detected_at"] for d in db.defects.find()}
    assert after == {key: found + timedelta(days=3) for key, found in before.items()}
    assert db.images.count_documents({}) == 16


def test_a_failed_refresh_can_be_retried_at_once(db, monkeypatch):
    def fail(*_):
        raise RuntimeError

    with monkeypatch.context() as patch:
        patch.setattr("app.seed._write", fail)
        with pytest.raises(RuntimeError):
            refresh_samples(db, now=TODAY)
    assert refresh_samples(db, now=TODAY + timedelta(seconds=1))


def test_a_server_that_crashed_while_writing_is_replaced(db, monkeypatch):
    def crash(*_):
        raise SystemExit  # nothing gets to clean up

    with monkeypatch.context() as patch:
        patch.setattr("app.seed._write", crash)
        with pytest.raises(SystemExit):
            refresh_samples(db, now=TODAY)
    assert not refresh_samples(db, now=TODAY + LEASE / 2)
    assert refresh_samples(db, now=TODAY + LEASE)


@needs_mongo
def test_only_one_server_writes(db):
    with ThreadPoolExecutor(8) as servers:
        results = list(servers.map(lambda _: refresh_samples(db, now=TODAY), range(8)))
    assert sorted(results) == [False] * 7 + [True]


def test_seeding_and_removing_leave_real_records_alone(client, db, tech_headers):
    real = save_defect(client, tech_headers)
    stale = {"source": "seed", "analysis_id": "old"}
    db.defects.insert_one(dict(stale))
    refresh_samples(db)
    assert db.defects.count_documents(stale) == 0
    assert db.defects.count_documents({}) == len(RECORDS) + 1

    assert remove_samples(db) == len(RECORDS)
    assert client.get(f"/api/defects/{real['id']}", headers=tech_headers).status_code == 200
    assert client.get(f"/api/images/{real['photoId']}").status_code == 200
    assert db.images.count_documents({}) == 2


def test_not_even_an_admin_deletes_a_sample_record(client, db, admin_headers):
    refresh_samples(db)
    sample = db.defects.find_one({"source": "seed"})
    assert client.delete(f"/api/defects/{sample['_id']}", headers=admin_headers).status_code == 403
    assert db.defects.count_documents({}) == len(RECORDS)
    assert client.get(f"/api/images/{sample['photo_id']}").status_code == 200


def test_the_server_seeds_itself_when_asked(settings, db, pipeline):
    from fastapi.testclient import TestClient

    from app.main import create_app

    settings.seed_sample_data = True
    with TestClient(create_app(settings=settings, db=db, load_pipeline=lambda _: pipeline)) as client:
        page = client.get("/api/defects", headers=demo_headers(client)).json()
    assert page["total"] == len(RECORDS)
    newest = datetime.fromisoformat(page["items"][0]["detectedAt"])
    assert utcnow() - timedelta(days=2) < newest < utcnow()


def test_a_failed_refresh_is_tried_again_soon(settings, db, pipeline, monkeypatch):
    from fastapi.testclient import TestClient

    from app import main

    attempts = []

    def fail_once(database):
        attempts.append(1)
        if len(attempts) == 1:
            raise RuntimeError
        return refresh_samples(database)

    assert main.SAMPLE_CHECK_SECONDS <= 60
    monkeypatch.setattr(main, "SAMPLE_CHECK_SECONDS", 0.05)
    monkeypatch.setattr(main, "refresh_samples", fail_once)
    settings.seed_sample_data = True
    with TestClient(main.create_app(settings=settings, db=db, load_pipeline=lambda _: pipeline)):
        for _ in range(100):
            if db.defects.count_documents({}) == len(RECORDS):
                break
            time.sleep(0.05)
    assert db.defects.count_documents({}) == len(RECORDS)
