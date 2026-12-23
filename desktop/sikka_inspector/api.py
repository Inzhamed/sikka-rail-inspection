"""Client for the Sikka API. Knows nothing about the user interface.

The contract is backend/app/schemas.py. Boxes are fractions (0 to 1) of the upright photo.
"""

from __future__ import annotations

import ipaddress
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from math import ceil
from typing import Any, Literal, TypeVar

import httpx

DEFAULT_SERVER = "http://localhost:8000/api"

Severity = Literal["low", "medium", "high", "critical"]
Status = Literal["pending", "scheduled", "in-progress", "resolved", "false-alarm"]
Verdict = Literal["damage", "joint", "healthy", "nothing_found"]
# The damage a person can report when the model missed it.
MissedType = Literal["Squats", "SSquats"]
PhotoProblem = Literal["noisy", "blurred", "dark", "overexposed"]
Box = tuple[float, float, float, float]
T = TypeVar("T")

# A photo may wait behind eight others on a small server, and a sleeping free server holds the
# first request for about a minute.
SLOW = httpx.Timeout(20, read=150, write=60)
NORMAL = httpx.Timeout(20, read=75)
QUICK = httpx.Timeout(5)

# The most the server lists at once.
LIST_SIZE = 500


class ApiError(Exception):
    """A call that failed. `status` is None when there was no usable answer."""

    def __init__(self, status: int | None = None, detail: str = "", retry_after: int | None = None) -> None:
        super().__init__(detail or (f"HTTP {status}" if status else self.__class__.__name__))
        self.status = status
        self.detail = detail
        self.retry_after = retry_after


class SessionEnded(ApiError):
    """The server no longer accepts this session: sign in again."""


class ServerUnreachable(ApiError):
    """Nothing from Sikka answered. It may be asleep, starting or out of reach."""


class ServerTooSlow(ApiError):
    """The request arrived, but no answer came in time."""


class NotSikka(ApiError):
    """Something answers at this address, but not the Sikka API."""


@dataclass(frozen=True)
class Photo:
    """The file exactly as it was opened. What is on screen and what is sent are the same bytes."""

    name: str
    content: bytes
    media_type: str


@dataclass(frozen=True)
class Place:
    lat: float
    lng: float
    track: str = ""
    km: float | None = None

    @classmethod
    def from_json(cls, data: dict) -> Place:
        return cls(data["lat"], data["lng"], data["trackId"], data["kmMarker"])

    def to_json(self) -> dict:
        return {"lat": self.lat, "lng": self.lng, "trackId": self.track, "kmMarker": self.km}


@dataclass(frozen=True)
class Detection:
    name: str
    kind: Literal["damage", "joint", "healthy"]
    severity: Severity | None
    confidence: float
    box: Box

    @classmethod
    def from_json(cls, data: dict) -> Detection:
        x1, y1, x2, y2 = data["box"]
        return cls(data["displayName"], data["kind"], data["severity"], data["confidence"], (x1, y1, x2, y2))


@dataclass(frozen=True)
class Analysis:
    id: str
    photo_id: str
    thumbnail_id: str
    verdict: Verdict
    primary: Detection | None
    detections: tuple[Detection, ...]
    rail_detection: Literal["cropped", "not_found", "skipped", "no_rail"]
    rail_box: Box | None
    rotated: bool
    photo_problems: tuple[PhotoProblem, ...]
    queue_ms: float
    total_ms: float

    @classmethod
    def from_json(cls, data: dict) -> Analysis:
        return cls(
            id=data["id"],
            photo_id=data["photoId"],
            thumbnail_id=data["thumbnailId"],
            verdict=data["verdict"],
            primary=Detection.from_json(data["primary"]) if data["primary"] else None,
            detections=tuple(Detection.from_json(item) for item in data["detections"]),
            rail_detection=data["railDetection"],
            rail_box=tuple(data["railBox"]) if data["railBox"] else None,
            rotated=data["rotated"],
            photo_problems=tuple(data.get("photoProblems", ())),  # an older server does not check
            queue_ms=data["timingsMs"]["queue"],
            total_ms=data["timingsMs"]["total"],
        )

    @property
    def can_be_saved(self) -> bool:
        return self.verdict in ("damage", "joint")

    @property
    def shows_a_rail(self) -> bool:
        """Damage that the model missed can only be on a rail."""
        return self.rail_detection != "no_rail"


@dataclass(frozen=True)
class Defect:
    """A saved record, as it is in a list."""

    id: str
    name: str
    kind: Literal["damage", "joint", "healthy"]
    source: str
    is_demo: bool
    severity: Severity
    status: Status
    place: Place
    # The model's score, or None when a person reported damage the model missed.
    confidence: float | None
    saved_at: datetime
    photo_taken_at: datetime | None
    saved_by: str
    can_edit: bool
    # How many records this photo gave, this one included.
    from_photo: int = 1

    @classmethod
    def from_json(cls, data: dict) -> Defect:
        taken = data["photoTakenAt"]
        return cls(
            id=data["id"],
            name=data["displayName"],
            kind=data["kind"],
            source=data["source"],
            is_demo=data["isDemo"],
            severity=data["severity"],
            status=data["status"],
            place=Place.from_json(data["location"]),
            confidence=data["confidence"],
            saved_at=datetime.fromisoformat(data["detectedAt"]),
            photo_taken_at=datetime.fromisoformat(taken) if taken else None,
            saved_by=data["createdBy"],
            can_edit=data["canEdit"],
            from_photo=1 + len(data.get("samePhoto", ())),  # not in lists
        )

    @property
    def is_closed(self) -> bool:
        return self.status in ("resolved", "false-alarm")


@dataclass(frozen=True)
class Change:
    """One line of the history of a record."""

    event: Literal["status", "place", "severity", "team", "date"]
    status: Status
    old_place: Place | None
    old: str | None
    new: str | None
    by: str
    at: datetime

    @classmethod
    def from_json(cls, data: dict) -> Change:
        old_place = data["previousLocation"]
        return cls(
            event=data["event"],
            status=data["status"],
            old_place=Place.from_json(old_place) if old_place else None,
            old=data["previousValue"],
            new=data["newValue"],
            by=data["changedBy"],
            at=datetime.fromisoformat(data["changedAt"]),
        )


@dataclass(frozen=True)
class Record:
    """Everything the app shows about one saved record."""

    defect: Defect
    photo_id: str
    # What the record is about, or None when the model has no box for it.
    detection: Detection | None
    note: str
    history: tuple[Change, ...]

    @classmethod
    def from_json(cls, data: dict) -> Record:
        index = data["detectionIndex"]
        # People can change the severity, and the photo must not go on showing what the model thought.
        found = None if index is None else {**data["detections"][index], "severity": data["severity"]}
        return cls(
            defect=Defect.from_json(data),
            photo_id=data["photoId"],
            detection=Detection.from_json(found) if found else None,
            note=data["description"],
            history=tuple(Change.from_json(entry) for entry in data["history"]),
        )


@dataclass(frozen=True)
class RecordList:
    """The newest records, and how many there are in all."""

    items: tuple[Defect, ...]
    total: int

    @classmethod
    def from_json(cls, data: dict) -> RecordList:
        return cls(tuple(Defect.from_json(item) for item in data["items"]), data["total"])


@dataclass(frozen=True)
class Session:
    token: str
    user_name: str
    role: str

    @classmethod
    def from_json(cls, data: dict) -> Session:
        return cls(data["accessToken"], data["user"]["name"], data["user"]["role"])

    @property
    def is_demo(self) -> bool:
        return self.role == "demo"


def normalise_server(text: str) -> str:
    """The API address from what somebody typed: "localhost:8000" becomes "http://localhost:8000/api"."""
    text = text.strip()
    if not text:
        return DEFAULT_SERVER
    if any(character.isspace() for character in text):
        raise ValueError("Not a server address")
    if "://" not in text:
        guess = _parse_url(f"http://{text}")
        text = f"{'http' if _is_this_computer(guess.host) else 'https'}://{text}"
    url = _parse_url(text)
    if url.scheme not in ("http", "https") or not url.host or url.userinfo or url.query or url.fragment:
        raise ValueError("Not a server address")
    text = text.rstrip("/")
    return text if url.path.strip("/") else f"{text}/api"


def exposes_password(server: str) -> bool:
    """True when a password sent to this server could be read on the way."""
    url = _parse_url(server)
    return url.scheme != "https" and not _is_this_computer(url.host)


def _parse_url(text: str) -> httpx.URL:
    try:
        return httpx.URL(text)
    except (httpx.InvalidURL, ValueError) as error:
        raise ValueError("Not a server address") from error


def _is_this_computer(host: str) -> bool:
    if host == "localhost" or host.endswith(".localhost"):
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def read_retry_after(header: str | None, now: datetime | None = None) -> int | None:
    """Seconds from a Retry-After header, which may also be a date."""
    if not header:
        return None
    if header.strip().isdecimal():
        return int(header)
    try:
        when = parsedate_to_datetime(header)
        return max(0, ceil((when - (now or datetime.now(UTC))).total_seconds()))
    except (TypeError, ValueError):
        return None


class SikkaClient:
    def __init__(self, server: str = DEFAULT_SERVER, transport: httpx.BaseTransport | None = None) -> None:
        self.server = normalise_server(server)
        self.session: Session | None = None
        # Redirects are not followed: a password must not travel to an address nobody typed.
        self._http = httpx.Client(timeout=NORMAL, transport=transport, headers={"Accept": "application/json"})

    def health(self) -> None:
        """Return when the Sikka API answers, raise otherwise."""
        try:
            answer = self._request("GET", "/health", auth=False, timeout=QUICK)
            if _json(answer).get("status") == "ok":
                return
        except ServerTooSlow as error:
            raise ServerUnreachable from error
        except ServerUnreachable:
            raise
        except ApiError as error:
            raise NotSikka(error.status, error.detail) from error
        raise NotSikka

    def login(self, email: str, password: str) -> Session:
        return self._open_session("/auth/login", {"email": email, "password": password})

    def login_demo(self) -> Session:
        return self._open_session("/auth/demo")

    def inspect(self, photo: Photo, rail_crop: str = "auto") -> Analysis:
        # The file name stays here: the server has no use for it, and it can be personal.
        files = {"image": ("photo", photo.content, photo.media_type)}
        response = self._request("POST", "/analyses", files=files, data={"railCrop": rail_crop}, timeout=SLOW)
        return _read(Analysis.from_json, response)

    def save_defect(
        self,
        analysis_id: str,
        place: Place,
        note: str = "",
        findings: Sequence[int] = (),
        missed: Sequence[MissedType] = (),
        taken_at: datetime | None = None,
    ) -> Defect:
        """Save findings by their position in the analysis, and damage the model missed. Neither: the main finding.

        The answer is the most urgent one.

        Safe to repeat: what the server already made from this analysis is not made again.
        """
        body = {
            "analysisId": analysis_id,
            "location": place.to_json(),
            "description": note,
            "source": "desktop",
            "detections": list(findings),
            "missed": list(missed),
            "photoTakenAt": taken_at.isoformat() if taken_at else None,
        }
        return _read(Defect.from_json, self._request("POST", "/defects", json=body))

    def records(self) -> RecordList:
        return _read(RecordList.from_json, self._request("GET", "/defects", params={"limit": LIST_SIZE}))

    def record(self, record_id: str) -> Record:
        return _read(Record.from_json, self._request("GET", f"/defects/{record_id}"))

    def image(self, image_id: str) -> bytes:
        return self._request("GET", f"/images/{image_id}").content

    def correct(
        self,
        seen: Defect,
        place: Place | None = None,
        severity: Severity | None = None,
        status: Status | None = None,
    ) -> Record:
        """Change a record. `seen` is what was on screen: when it is no longer true, the server refuses with 409."""
        changes, before = {}, {}
        if place:
            changes["location"], before["location"] = place.to_json(), seen.place.to_json()
        if severity:
            changes["severity"], before["severity"] = severity, seen.severity
        if status:
            changes["status"], before["status"] = status, seen.status
        return _read(Record.from_json, self._request("PATCH", f"/defects/{seen.id}", json={**changes, "seen": before}))

    def _open_session(self, path: str, body: dict | None = None) -> Session:
        self.session = _read(Session.from_json, self._request("POST", path, auth=False, json=body))
        return self.session

    def _request(self, method: str, path: str, *, auth: bool = True, **options: Any) -> httpx.Response:
        session = self.session if auth else None
        response = self._send(method, path, session, options)
        if response.status_code == 401 and session:
            if session.is_demo:
                # Nobody typed anything to open this session, so nobody is asked to open the next one.
                response = self._send(method, path, self.login_demo(), options)
            if response.status_code == 401:
                raise SessionEnded(401, _detail(response))
        if not response.is_success:
            raise _error(response)
        return response

    def _send(self, method: str, path: str, session: Session | None, options: dict) -> httpx.Response:
        headers = {"Authorization": f"Bearer {session.token}"} if session else {}
        try:
            return self._http.request(method, f"{self.server}{path}", headers=headers, **options)
        except (httpx.ReadTimeout, httpx.WriteTimeout) as error:
            raise ServerTooSlow from error
        except httpx.HTTPError as error:
            raise ServerUnreachable from error


def _error(response: httpx.Response) -> ApiError:
    status, detail = response.status_code, _detail(response)
    # Sikka explains every error. Without that, a 502, 503 or 504 comes from the proxy in front of
    # a server that is not running yet.
    if status in (502, 504) or (status == 503 and not detail):
        return ServerUnreachable(status)
    return ApiError(status, detail, read_retry_after(response.headers.get("Retry-After")))


def _json(response: httpx.Response) -> dict:
    try:
        body = response.json()
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def _detail(response: httpx.Response) -> str:
    detail = _json(response).get("detail")
    return detail if isinstance(detail, str) else ""


def _read(parse: Callable[[dict], T], response: httpx.Response) -> T:
    try:
        return parse(_json(response))
    except (KeyError, TypeError, ValueError) as error:
        raise ApiError(None, "The server sent an answer this version of the app does not understand") from error
