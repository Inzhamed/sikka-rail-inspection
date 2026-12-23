import httpx
import pytest
from conftest import defect_json, session_json
from sikka_inspector.api import Place
from sikka_inspector.jobs import Waiting
from sikka_inspector.records import Records
from sikka_inspector.wording import CHANGED_BY_SOMEONE, job_text

THERE = {"lat": 35, "lng": 1, "trackId": "", "kmMarker": None}


@pytest.fixture
def records(client, runner, clock, server) -> Records:
    listed = [defect_json(), defect_json(id="d2"), defect_json(id="sample", source="seed", canEdit=False)]
    server.on("GET /defects", (200, {"items": listed, "total": 3}))
    server.on("GET /defects/d1", (200, defect_json()))
    server.on("GET /defects/d2", (200, defect_json(id="d2")))
    server.on("GET /images/p1", (200, b"a photo"))
    return Records(client, runner, clock=clock)


def opened(records, runner) -> Records:
    records.load("d1")
    runner.answer()
    runner.answer()
    return records


def test_list_has_no_samples_and_then_the_wanted_record_opens(records, runner):
    opened(records, runner)
    assert [item.id for item in records.items] == ["d1", "d2"]
    assert not records.is_cut_short
    assert (records.record.defect.id, records.picture) == ("d1", b"a photo")
    assert records.can_correct


def test_late_record_never_replaces_another(records, runner):
    opened(records, runner)
    records.open("d1")
    records.open("d2")
    runner.answer(1)
    runner.answer(0)
    assert records.record.defect.id == "d2"


def test_correction_reaches_the_record_and_the_list(records, runner, server):
    opened(records, runner)
    server.on("PATCH /defects/d1", (200, defect_json(location=THERE, severity="low")))
    records.correct(Place(35, 1), "low")
    assert records.is_correcting
    records.set_status("false-alarm")
    assert len(runner.pending) == 1, "one change at a time"
    runner.answer()
    assert records.record.defect.place == records.items[0].place == Place(35, 1)
    assert records.news == "Place corrected to 35.00000, 1.00000. Severity changed to Monitor."


def test_nothing_changed_is_not_sent(records, runner):
    opened(records, runner).correct()
    assert not runner.pending


def test_a_colleague_was_faster(records, runner, server):
    opened(records, runner)
    server.on("PATCH /defects/d1", (409, {"detail": "This defect has just been changed, please reload it"}))
    server.on("GET /defects/d1", (200, defect_json(status="scheduled")))
    records.correct(Place(35, 1))
    runner.answer()
    assert records.record is None, "what was on screen is out of date"
    runner.answer()
    assert records.record.defect.status == records.items[0].status == "scheduled"
    assert records.news == CHANGED_BY_SOMEONE
    assert records.jobs.failure is None


def test_full_history_is_not_a_conflict(records, runner, server):
    opened(records, runner)
    server.on("PATCH /defects/d1", (409, {"detail": "This defect has too many changes"}))
    records.set_status("false-alarm")
    runner.answer()
    assert job_text(records.jobs) == "The change was not saved. This record has reached its limit of changes."
    assert records.record


@pytest.mark.parametrize("is_open", [True, False])
def test_deleted_record_leaves_the_list(records, runner, server, is_open):
    opened(records, runner)
    if is_open:
        server.on("PATCH /defects/d1", (404, {"detail": "Defect not found"}))
        records.set_status("false-alarm")
    else:
        server.on("GET /defects/d1", (404, {"detail": "Defect not found"}))
        records.open("d1")
    runner.answer()
    assert [item.id for item in records.items] == ["d2"]
    assert records.record is None
    assert job_text(records.jobs).endswith("It has been deleted.")


def test_record_without_its_photo_can_be_corrected(records, runner, server):
    server.on("GET /images/p1", (404, {"detail": "Image not found"}))
    assert opened(records, runner).can_correct
    assert records.picture == b""


def test_photo_that_did_not_arrive_is_waited_for(records, runner, server):
    server.on("GET /images/p1", httpx.ConnectError("refused"), (200, b"a photo"))
    opened(records, runner)
    assert records.jobs.waiting is Waiting.FOR_SERVER


def test_ended_session_resumes_the_correction(records, runner, server, client):
    opened(records, runner)
    server.on("PATCH /defects/d1", (401, {"detail": "x"}), (200, defect_json(status="false-alarm")))
    server.on("POST /auth/login", (200, session_json("fresh")))
    records.set_status("false-alarm")
    runner.answer()
    assert records.jobs.waiting is Waiting.FOR_SIGN_IN
    client.login("sam@example.org", "password")
    records.jobs.resume()
    runner.answer()
    assert records.news == "Marked as false alarm."


def test_long_list_says_that_it_is_cut_short(records, runner, server):
    server.on("GET /defects", (200, {"items": [defect_json()], "total": 812}))
    records.load()
    runner.answer()
    assert records.is_cut_short
