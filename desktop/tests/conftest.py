import json
import os
from collections.abc import Callable

import httpx
import pytest

# Before any Qt import, so the tests need no screen.
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from sikka_inspector.api import Photo, Session, SikkaClient

SQUAT = {
    "label": "Squats",
    "displayName": "Squat",
    "kind": "damage",
    "confidence": 0.7431,
    "severity": "high",
    "box": [0.25, 0.4, 0.5, 0.6],
}
JOINT = {**SQUAT, "label": "Joint", "displayName": "Rail joint", "kind": "joint", "severity": "low"}
HEALTHY = {**SQUAT, "label": "Healthy", "displayName": "Healthy rail", "kind": "healthy", "severity": None}


def analysis_json(*detections: dict, verdict: str = "damage", **changes) -> dict:
    return {
        "id": "a1",
        "photoId": "p1",
        "thumbnailId": "t1",
        "verdict": verdict,
        "primary": next((d for d in detections if d["severity"]), None),
        "detections": list(detections),
        "railDetection": "skipped",
        "railConfidence": None,
        "railBox": None,
        "rotated": False,
        "photoProblems": [],
        "imageSize": [640, 640],
        "timingsMs": {"queue": 0.0, "rail": 2.0, "defects": 80.0, "total": 90.0},
        "expiresAt": "2026-12-22T12:00:00Z",
        **changes,
    }


def defect_json(**changes) -> dict:
    return {
        "id": "d1",
        "displayName": "Squat",
        "kind": "damage",
        "source": "desktop",
        "isDemo": False,
        "location": {"lat": 36.75, "lng": 3.06, "trackId": "DZ-04", "kmMarker": None},
        **changes,
    }


def session_json(token: str = "new", role: str = "technician") -> dict:
    return {"accessToken": token, "tokenType": "bearer", "user": {"id": "u", "name": "Sam", "email": "", "role": role}}


class FakeServer:
    """Answers by "METHOD /path". A list is used up from the left, its last entry stays."""

    def __init__(self) -> None:
        self.answers: dict[str, list] = {"GET /health": [(200, {"status": "ok"})]}
        self.requests: list[httpx.Request] = []

    def on(self, route: str, *answers) -> None:
        self.answers[route] = list(answers)

    def __call__(self, request: httpx.Request) -> httpx.Response:
        request.read()
        self.requests.append(request)
        answers = self.answers[f"{request.method} {request.url.path.removeprefix('/api')}"]
        answer = answers.pop(0) if len(answers) > 1 else answers[0]
        if isinstance(answer, Exception):
            raise answer
        status, body, *headers = answer
        content = body if isinstance(body, str) else json.dumps(body)
        return httpx.Response(status, content=content, headers=headers[0] if headers else {})

    def calls(self, route: str) -> list[httpx.Request]:
        return [r for r in self.requests if f"{r.method} {r.url.path.removeprefix('/api')}" == route]


class ManualRunner:
    """Stands in for the background threads: work waits until the test says so, in any order."""

    def __init__(self) -> None:
        self.pending: list[tuple[Callable, Callable]] = []

    def __call__(self, work: Callable, finished: Callable) -> None:
        self.pending.append((work, finished))

    def answer(self, index: int = 0) -> None:
        from sikka_inspector.api import ApiError

        work, finished = self.pending.pop(index)
        try:
            result = work()
        except ApiError as error:
            finished(None, error)
        else:
            finished(result, None)


class Clock:
    now = 1000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def server() -> FakeServer:
    return FakeServer()


@pytest.fixture
def client(server) -> SikkaClient:
    client = SikkaClient("http://localhost:8000/api", transport=httpx.MockTransport(server))
    client.session = Session("old", "Sam", "technician")
    return client


@pytest.fixture
def runner() -> ManualRunner:
    return ManualRunner()


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def photo() -> Photo:
    return Photo("a.jpg", b"photo a", "image/jpeg")
