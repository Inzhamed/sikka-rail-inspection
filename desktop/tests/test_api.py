import json
from datetime import UTC, datetime

import httpx
import pytest
from conftest import HEALTHY, SQUAT, analysis_json, defect_json, session_json
from sikka_inspector.api import (
    ApiError,
    Defect,
    NotSikka,
    Place,
    ServerTooSlow,
    ServerUnreachable,
    Session,
    SessionEnded,
    SikkaClient,
    exposes_password,
    normalise_server,
    read_retry_after,
)


@pytest.mark.parametrize(
    ("typed", "server"),
    [
        ("", "http://localhost:8000/api"),
        ("localhost:8000", "http://localhost:8000/api"),
        ("127.0.0.1:8011/api/", "http://127.0.0.1:8011/api"),
        ("sikka.example.org", "https://sikka.example.org/api"),
        (" http://10.0.0.5:8000 ", "http://10.0.0.5:8000/api"),
        ("https://example.org/sikka/api", "https://example.org/sikka/api"),
    ],
)
def test_server_address(typed, server):
    assert normalise_server(typed) == server


@pytest.mark.parametrize(
    "typed", ["ftp://example.org", "https://", "https://me:secret@example.org", "http://a b", "x:y"]
)
def test_bad_server_address(typed):
    with pytest.raises(ValueError):
        normalise_server(typed)


@pytest.mark.parametrize(
    ("server", "exposed"),
    [
        ("http://localhost:8000/api", False),
        ("http://127.0.0.1/api", False),
        ("http://[::1]:8000/api", False),
        ("https://example.org/api", False),
        ("http://example.org/api", True),
        ("http://192.168.1.20/api", True),
        ("http://localhost.example.org/api", True),
    ],
)
def test_password_over_plain_http(server, exposed):
    assert exposes_password(server) is exposed


def test_retry_after():
    assert read_retry_after("12") == 12
    assert read_retry_after("Tue, 22 Dec 2026 10:01:00 GMT", datetime(2026, 12, 22, 10, tzinfo=UTC)) == 60
    assert read_retry_after("soon") is None
    assert read_retry_after(None) is None


def test_inspect_sends_the_opened_bytes_and_reads_the_result(server, client, photo):
    rail = [0.1, 0.0, 0.9, 1.0]
    server.on("POST /analyses", (201, analysis_json(SQUAT, railBox=rail, railDetection="cropped")))
    analysis = client.inspect(photo, "always")

    request = server.requests[0]
    assert request.headers["Authorization"] == "Bearer old"
    assert b"photo a" in request.content
    assert b"always" in request.content
    assert b"a.jpg" not in request.content
    assert (analysis.verdict, analysis.photo_id, analysis.thumbnail_id) == ("damage", "p1", "t1")
    assert analysis.primary.box == (0.25, 0.4, 0.5, 0.6)
    assert analysis.rail_box == tuple(rail)


def test_errors_carry_the_reason_and_the_wait(server, client, photo):
    server.on("POST /analyses", (429, {"detail": "Too many requests"}, {"Retry-After": "90"}))
    with pytest.raises(ApiError) as caught:
        client.inspect(photo)
    assert (caught.value.status, caught.value.detail, caught.value.retry_after) == (429, "Too many requests", 90)


@pytest.mark.parametrize(
    ("answer", "error"),
    [
        (httpx.ConnectError("refused"), ServerUnreachable),
        (httpx.ConnectTimeout("no answer"), ServerUnreachable),
        (httpx.ReadTimeout("slow"), ServerTooSlow),
        ((502, "<h1>Bad gateway</h1>"), ServerUnreachable),
        ((503, "<h1>Starting</h1>"), ServerUnreachable),
        ((201, {"id": "a1"}), ApiError),
        ((201, "[]"), ApiError),
        ((302, "", {"Location": "https://elsewhere.example"}), ApiError),
    ],
)
def test_unusable_answers(server, client, photo, answer, error):
    server.on("POST /analyses", answer)
    with pytest.raises(ApiError) as caught:
        client.inspect(photo)
    assert type(caught.value) is error
    assert len(server.requests) == 1


def test_busy_server_is_not_a_sleeping_one(server, client, photo):
    server.on("POST /analyses", (503, {"detail": "Many photos"}, {"Retry-After": "10"}))
    with pytest.raises(ApiError) as caught:
        client.inspect(photo)
    assert not isinstance(caught.value, ServerUnreachable)
    assert caught.value.retry_after == 10


def test_health(server, client):
    client.health()
    assert "Authorization" not in server.requests[0].headers
    for answer in [(200, "<html>a website</html>"), (404, {"detail": "Not Found"})]:
        server.on("GET /health", answer)
        with pytest.raises(NotSikka):
            client.health()
    for answer in [httpx.ReadTimeout("asleep"), httpx.ConnectError("off")]:
        server.on("GET /health", answer)
        with pytest.raises(ServerUnreachable):
            client.health()


def test_expired_staff_session_is_reported(server, client, photo):
    server.on("POST /analyses", (401, {"detail": "Not signed in"}))
    with pytest.raises(SessionEnded):
        client.inspect(photo)


def test_wrong_password_is_not_an_ended_session(server, client):
    server.on("POST /auth/login", (401, {"detail": "Invalid email or password"}))
    with pytest.raises(ApiError, match="Invalid email or password") as caught:
        client.login("a@b.c", "wrong")
    assert type(caught.value) is ApiError


def test_demo_session_renews_itself_once(server, client, photo):
    client.session = Session("old", "Demo visitor", "demo")
    server.on("POST /auth/demo", (200, session_json("fresh", "demo")))
    server.on("POST /analyses", (401, {"detail": "x"}), (201, analysis_json(SQUAT)))
    assert client.inspect(photo).id == "a1"
    assert [r.headers["Authorization"] for r in server.calls("POST /analyses")] == ["Bearer old", "Bearer fresh"]

    server.on("POST /analyses", (401, {"detail": "x"}))
    with pytest.raises(SessionEnded):
        client.inspect(photo)
    assert len(server.calls("POST /auth/demo")) == 2


def test_save_defect(server, client):
    server.on("POST /defects", (201, defect_json()), (200, defect_json()))
    place = Place(36.75, 3.06, "DZ-04")
    first, second = client.save_defect("a1", place, "note"), client.save_defect("a1", place, "note")
    assert first == second
    assert first.place == place
    assert b'"source":"desktop"' in server.requests[0].content
    assert json.loads(server.requests[0].content)["detections"] == [], "the server picks the main one"
    client.save_defect("a1", place, "", (0, 2), ("Squats",), datetime(2026, 12, 20, 13, 5, tzinfo=UTC))
    body = json.loads(server.requests[-1].content)
    assert (body["detections"], body["missed"]) == ([0, 2], ["Squats"])
    assert body["photoTakenAt"] == "2026-12-20T13:05:00+00:00"


def test_records(server, client):
    server.on("GET /defects", (200, {"items": [defect_json(), defect_json(id="d2", canEdit=False)], "total": 812}))
    page = client.records()
    assert server.requests[0].url.params["limit"] == "500"
    assert [(item.id, item.can_edit) for item in page.items] == [("d1", True), ("d2", False)]
    assert page.total == 812


def test_record_is_drawn_with_the_severity_people_gave_it(server, client):
    server.on("GET /defects/d1", (200, defect_json(severity="critical", detections=[HEALTHY, SQUAT], detectionIndex=1)))
    record = client.record("d1")
    assert (record.detection.name, record.detection.severity) == ("Squat", "critical")


def test_correction_says_what_was_on_screen(server, client):
    server.on("PATCH /defects/d1", (200, defect_json()))
    seen = Defect.from_json(defect_json())
    client.correct(seen, place=Place(35, 1, "", 2.5))
    assert json.loads(server.requests[-1].content) == {
        "location": {"lat": 35, "lng": 1, "trackId": "", "kmMarker": 2.5},
        "seen": {"location": {"lat": 36.75, "lng": 3.06, "trackId": "DZ-04", "kmMarker": None}},
    }
    client.correct(seen, severity="low", status="false-alarm")
    assert json.loads(server.requests[-1].content) == {
        "severity": "low",
        "status": "false-alarm",
        "seen": {"severity": "high", "status": "pending"},
    }


def test_default_client_needs_no_session():
    assert SikkaClient().session is None
