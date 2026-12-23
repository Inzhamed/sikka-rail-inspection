import json
import os
import struct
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
    """A record as the server sends it on its own. Lists have the same fields and a few less."""
    return {
        "id": "d1",
        "displayName": "Squat",
        "kind": "damage",
        "source": "desktop",
        "isDemo": False,
        "severity": "high",
        "status": "pending",
        "location": {"lat": 36.75, "lng": 3.06, "trackId": "DZ-04", "kmMarker": None},
        "confidence": 0.7431,
        "detectedAt": "2026-12-22T11:00:00Z",
        "photoTakenAt": None,
        "createdBy": "Sam",
        "canEdit": True,
        "photoId": "p1",
        "detections": [SQUAT],
        "detectionIndex": 0,
        "samePhoto": [],
        "description": "",
        "history": [change_json()],
        **changes,
    }


def change_json(**changes) -> dict:
    return {
        "event": "status",
        "status": "pending",
        "previousLocation": None,
        "previousValue": None,
        "newValue": None,
        "changedBy": "Sam",
        "changedAt": "2026-12-22T11:00:00Z",
        **changes,
    }


def camera_photo(
    lat: float | None = None,
    lng: float | None = None,
    taken_at: str = "",
    offset: str = "",
    *,
    order: str = ">",
    sides: tuple[str, str] | None = None,
    second: int = 100,
    jpeg: bytes = b"\xff\xd8\xff\xd9",
) -> bytes:
    """A JPEG with what a camera writes into it. `second` is what seconds are divided by."""

    def directory(at: int, *entries: tuple[int, int, int, bytes]) -> bytes:
        """What does not fit in an entry follows the directory."""
        head, tail = struct.pack(order + "H", len(entries)), b""
        end = at + 2 + 12 * len(entries)
        for tag, kind, count, value in entries:
            where = value.ljust(4, b"\0") if len(value) <= 4 else struct.pack(order + "I", end + len(tail))
            tail += value if len(value) > 4 else b""
            head += struct.pack(order + "HHI", tag, kind, count) + where
        return (head + tail).ljust(200, b"\0")

    def text(tag: int, value: str) -> tuple[int, int, int, bytes]:
        return tag, 2, len(value) + 1, value.encode() + b"\0"

    def degrees(tag: int, value: float) -> tuple[int, int, int, bytes]:
        minutes = abs(value) % 1 * 60
        parts = (int(abs(value)), 1, int(minutes), 1, round(minutes % 1 * 60 * 100), second)
        return tag, 5, 3, struct.pack(order + "6I", *parts)

    def link(tag: int, at: int) -> tuple[int, int, int, bytes]:
        return tag, 4, 1, struct.pack(order + "I", at)

    place = ()
    if lat is not None and lng is not None:
        north, east = sides or ("S" if lat < 0 else "N", "W" if lng < 0 else "E")
        place = (text(1, north), degrees(2, lat), text(3, east), degrees(4, lng))
    times = [text(tag, value) for tag, value in ((0x9003, taken_at), (0x9011, offset)) if value]
    tiff = (b"II" if order == "<" else b"MM") + struct.pack(order + "HI", 42, 8)
    tiff += directory(8, link(0x8769, 208), link(0x8825, 408)) + directory(208, *times) + directory(408, *place)
    payload = b"Exif\0\0" + tiff
    return jpeg[:2] + b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload + jpeg[2:]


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
        content = body if isinstance(body, str | bytes) else json.dumps(body)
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
