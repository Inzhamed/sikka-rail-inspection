"""Integration test against a running API: set SIKKA_TEST_SERVER=http://localhost:8000/api to enable."""

import os
from datetime import UTC, datetime
from pathlib import Path

import pytest
from sikka_inspector.api import ApiError, Place, ServerUnreachable, Session, SikkaClient
from sikka_inspector.photo_file import decode, open_photo

SERVER = os.environ.get("SIKKA_TEST_SERVER")
SAMPLES = Path(__file__).resolve().parents[2] / "frontend" / "public" / "samples"

pytestmark = pytest.mark.skipif(not SERVER, reason="SIKKA_TEST_SERVER not set")


@pytest.fixture
def client() -> SikkaClient:
    client = SikkaClient(SERVER)
    client.health()
    client.login_demo()
    return client


def test_demo_inspect_and_save_twice(client):
    assert client.session.is_demo
    photo, _ = open_photo(SAMPLES / "squats-1.jpg")
    analysis = client.inspect(photo)
    assert analysis.verdict == "damage"
    assert analysis.primary.name == "Squat"
    assert all(0 <= side <= 1 for side in analysis.primary.box)

    place = Place(36.75, 3.06, "DZ-TEST", 1.5)
    defect = client.save_defect(analysis.id, place, "desktop integration test")
    assert (defect.source, defect.is_demo, defect.place) == ("desktop", True, place)
    assert client.save_defect(analysis.id, Place(1, 1)) == defect


def test_missed_damage_and_corrections(client):
    analysis = client.inspect(open_photo(SAMPLES / "healthy-1.jpg")[0])
    taken = datetime(2026, 12, 20, 13, 5, tzinfo=UTC)
    saved = client.save_defect(analysis.id, Place(36.75, 3.06, "DZ-TEST"), missed=("Squats",), taken_at=taken)
    assert (saved.name, saved.confidence, saved.photo_taken_at) == ("Squat", None, taken)

    assert saved.id in [item.id for item in client.records().items if item.can_edit]
    record = client.record(saved.id)
    assert record.detection is None
    assert decode(client.image(record.photo_id))[0] == "image/jpeg"

    moved = client.correct(saved, place=Place(35.7, -0.64), severity="critical").defect
    assert (moved.place, moved.severity) == (Place(35.7, -0.64), "critical")
    with pytest.raises(ApiError) as caught:
        client.correct(saved, place=Place(1, 1))
    assert caught.value.status == 409, "what this screen shows is out of date"

    assert client.correct(moved, status="false-alarm").defect.is_closed
    reopened = client.correct(client.record(saved.id).defect, status="pending")
    assert reopened.defect.status == "pending"
    assert {change.event for change in reopened.history} == {"status", "place", "severity"}


def test_joint_and_healthy(client):
    verdicts = {}
    for name in ("joint-1", "healthy-1"):
        analysis = client.inspect(open_photo(SAMPLES / f"{name}.jpg")[0])
        verdicts[name] = analysis.verdict
        if analysis.verdict == "healthy":
            with pytest.raises(ApiError) as caught:
                client.save_defect(analysis.id, Place(36.75, 3.06))
            assert caught.value.status == 409
    assert verdicts == {"joint-1": "joint", "healthy-1": "healthy"}


def test_refused_demo_token_is_renewed(client):
    client.session = Session("not-a-token", "Demo visitor", "demo")
    assert client.inspect(open_photo(SAMPLES / "squats-1.jpg")[0]).verdict == "damage"
    assert client.session.token != "not-a-token"


def test_bad_credentials_raise_readable_error():
    with pytest.raises(ApiError, match="Invalid email or password"):
        SikkaClient(SERVER).login("nobody@example.com", "wrong-password")


def test_unreachable_server():
    with pytest.raises(ServerUnreachable):
        SikkaClient("http://127.0.0.1:9/api").login_demo()
