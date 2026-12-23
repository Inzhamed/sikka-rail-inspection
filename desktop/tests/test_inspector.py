import httpx
import pytest
from conftest import HEALTHY, JOINT, SQUAT, analysis_json, defect_json, session_json
from sikka_inspector.api import Defect, Photo, Place
from sikka_inspector.inspector import Inspector
from sikka_inspector.jobs import GIVE_UP_AFTER, SLOW_AFTER, Kind, Waiting
from sikka_inspector.wording import job_text, saved_text

PLACE = Place(36.75, 3.06)
OFFLINE = httpx.ConnectError("refused")


@pytest.fixture
def inspector(client, runner, clock) -> Inspector:
    return Inspector(client, runner, clock=clock)


def inspected(inspector, server, runner, photo, *detections, verdict="damage") -> None:
    server.on("POST /analyses", (201, analysis_json(*detections, verdict=verdict)))
    inspector.open(photo)
    inspector.inspect()
    runner.answer()


def test_late_result_never_reaches_another_photo(inspector, server, runner, photo):
    server.on("POST /analyses", (201, analysis_json(SQUAT, id="for-a")), (201, analysis_json(SQUAT, id="for-b")))
    inspector.open(photo)
    inspector.inspect()
    inspector.open(Photo("b.jpg", b"photo b", "image/jpeg"))
    runner.answer()
    assert inspector.analysis is None
    assert not inspector.can_save

    inspector.inspect()
    runner.answer()
    assert inspector.analysis.id == "for-b"
    assert b"photo b" in server.requests[-1].content


def test_same_photo_opened_again_ignores_the_old_answer(inspector, server, runner, photo):
    server.on("POST /analyses", (201, analysis_json(SQUAT, id="old")), (201, analysis_json(SQUAT, id="new")))
    inspector.open(photo)
    inspector.inspect()
    inspector.open(photo)
    inspector.inspect()
    runner.answer(0)
    assert inspector.analysis is None
    runner.answer(0)
    assert inspector.analysis.id == "new"


@pytest.mark.parametrize(
    ("detections", "verdict", "can_save"),
    [([SQUAT], "damage", True), ([JOINT], "joint", True), ([HEALTHY], "healthy", False), ([], "nothing_found", False)],
)
def test_only_findings_can_be_saved(inspector, server, runner, photo, detections, verdict, can_save):
    inspected(inspector, server, runner, photo, *detections, verdict=verdict)
    assert inspector.can_save is can_save
    inspector.save(PLACE)
    assert bool(runner.pending) is can_save


def test_finding_is_saved_once(inspector, server, runner, photo):
    inspected(inspector, server, runner, photo, SQUAT)
    server.on("POST /defects", (201, defect_json()))
    inspector.save(PLACE)
    inspector.save(PLACE)
    assert len(runner.pending) == 1
    assert inspector.is_saving
    runner.answer()
    assert inspector.defect.id == "d1"
    assert not inspector.can_save


def test_correcting_one_of_several_says_nothing_about_the_others(inspector, server, runner, photo):
    inspected(inspector, server, runner, photo, SQUAT, JOINT)
    server.on("POST /defects", (201, defect_json(samePhoto=[{}])))
    inspector.save(PLACE, findings=(0, 1))
    runner.answer()
    assert saved_text(inspector.defect).startswith("2 findings saved at 36.75000")
    assert "To correct them, open Records." in saved_text(inspector.defect)
    inspector.corrected(Defect.from_json(defect_json(id="other")))
    assert inspector.defect.from_photo == 2
    there = {"lat": 35, "lng": 1, "trackId": "", "kmMarker": None}
    inspector.corrected(Defect.from_json(defect_json(location=there, samePhoto=[{}])))
    assert saved_text(inspector.defect).startswith("Defect saved at 35.00000")


def test_failed_new_inspection_keeps_the_last_result(inspector, server, runner, photo):
    inspected(inspector, server, runner, photo, SQUAT)
    server.on("POST /analyses", (429, {"detail": "x"}, {"Retry-After": "600"}))
    inspector.inspect()
    runner.answer()
    assert inspector.can_save


def test_ended_session_resumes_after_sign_in(inspector, server, client, runner, photo):
    inspected(inspector, server, runner, photo, SQUAT)
    server.on("POST /defects", (401, {"detail": "x"}), (201, defect_json()))
    server.on("POST /auth/login", (200, session_json("fresh")))
    inspector.save(PLACE, "a note")
    runner.answer()
    assert inspector.jobs.waiting is Waiting.FOR_SIGN_IN

    client.login("sam@example.org", "password")
    inspector.jobs.resume()
    runner.answer()
    assert inspector.defect.id == "d1"
    request = server.calls("POST /defects")[-1]
    assert request.headers["Authorization"] == "Bearer fresh"
    assert b"a note" in request.content


def test_declined_sign_in(inspector, server, runner, photo):
    inspected(inspector, server, runner, photo, SQUAT)
    server.on("POST /defects", (401, {"detail": "x"}))
    inspector.save(PLACE)
    runner.answer()
    inspector.jobs.give_up()
    assert job_text(inspector.jobs) == "The finding was not saved. Sign in to continue."
    assert inspector.can_save


def test_sleeping_server_then_ended_session(inspector, server, runner, clock, photo):
    """Each reason to wait gets its own chance, and neither repeats."""
    server.on("POST /analyses", OFFLINE, (401, {"detail": "x"}), (201, analysis_json(SQUAT)))
    server.on("GET /health", OFFLINE, (200, {"status": "ok"}))
    inspector.open(photo)
    inspector.inspect()
    runner.answer()
    assert inspector.jobs.waiting is Waiting.FOR_SERVER
    assert "may be starting" in job_text(inspector.jobs)

    inspector.jobs.tick()
    runner.answer()
    assert inspector.jobs.waiting is Waiting.FOR_SERVER
    inspector.jobs.tick()
    assert not runner.pending, "checks are spaced out"
    clock.now += 3
    inspector.jobs.tick()
    runner.answer()
    runner.answer()
    assert inspector.jobs.waiting is Waiting.FOR_SIGN_IN
    inspector.jobs.resume()
    runner.answer()
    assert inspector.analysis


def test_server_that_answers_health_only_is_not_retried_forever(inspector, server, runner, photo):
    server.on("POST /analyses", OFFLINE)
    inspector.open(photo)
    inspector.inspect()
    runner.answer()
    inspector.jobs.tick()
    runner.answer()
    runner.answer()
    assert inspector.jobs.failure
    assert not runner.pending
    assert len(server.calls("POST /analyses")) == 2


def test_waiting_for_the_server_ends(inspector, server, runner, clock, photo):
    server.on("POST /analyses", OFFLINE)
    inspector.open(photo)
    inspector.inspect()
    runner.answer()
    clock.now += GIVE_UP_AFTER + 1
    inspector.jobs.tick()
    assert "No connection to the server" in job_text(inspector.jobs)
    assert inspector.can_inspect


def test_slow_call_tells_busy_from_asleep(inspector, server, runner, clock, photo):
    server.on("POST /analyses", (201, analysis_json(SQUAT)))
    server.on("GET /health", httpx.ReadTimeout("asleep"), (200, {"status": "ok"}))
    inspector.open(photo)
    inspector.inspect()
    clock.now += SLOW_AFTER + 1
    inspector.jobs.tick()
    runner.answer(1)
    assert "may be starting" in job_text(inspector.jobs)
    clock.now += 5
    inspector.jobs.tick()
    runner.answer(1)
    assert job_text(inspector.jobs) == "Inspecting the photo, 10 seconds so far."
    runner.answer()
    assert inspector.analysis


@pytest.mark.parametrize(
    ("status", "seconds", "text"),
    [
        (429, 600, "You have used all the photos allowed per hour. Try again in 10 minutes."),
        (429, 40_000, "The demo has reached its photo limit for today. Try again in 11 hours."),
        (503, 10, "The server is busy with other photos. Your photo is still here. Try again in 10 seconds."),
    ],
)
def test_wait_is_shown_and_counts_down(inspector, server, runner, clock, photo, status, seconds, text):
    server.on("POST /analyses", (status, {"detail": "x"}, {"Retry-After": str(seconds)}))
    inspector.open(photo)
    inspector.inspect()
    runner.answer()
    assert job_text(inspector.jobs) == f"The photo was not inspected. {text}"
    clock.now += seconds
    assert job_text(inspector.jobs).endswith("You can try again now.")


def test_expired_result_has_to_be_inspected_again(inspector, server, runner, photo):
    inspected(inspector, server, runner, photo, SQUAT)
    server.on("POST /defects", (404, {"detail": "This analysis has expired"}))
    inspector.save(PLACE)
    runner.answer()
    assert inspector.jobs.failure.kind is Kind.SAVE
    assert "too old to save" in job_text(inspector.jobs)
    assert inspector.analysis is None
    assert inspector.can_inspect
