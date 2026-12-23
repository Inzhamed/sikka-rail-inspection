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
Verdict = Literal["damage", "joint", "healthy", "nothing_found"]
PhotoProblem = Literal["noisy", "blurred", "dark", "overexposed"]
Box = tuple[float, float, float, float]
T = TypeVar("T")

# A photo may wait behind eight others on a small server, and a sleeping free server holds the
# first request for about a minute.
SLOW = httpx.Timeout(20, read=150, write=60)
NORMAL = httpx.Timeout(20, read=75)
QUICK = httpx.Timeout(5)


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


@dataclass(frozen=True)
class Defect:
    id: str
    name: str
    kind: Literal["damage", "joint", "healthy"]
    source: str
    is_demo: bool
    place: Place
    # How many records this photo gave, this one included.
    from_photo: int = 1

    @classmethod
    def from_json(cls, data: dict) -> Defect:
        location = data["location"]
        return cls(
            id=data["id"],
            name=data["displayName"],
            kind=data["kind"],
            source=data["source"],
            is_demo=data["isDemo"],
            place=Place(location["lat"], location["lng"], location["trackId"], location["kmMarker"]),
            from_photo=1 + len(data.get("samePhoto", ())),  # an older server saves one for each photo
        )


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

    def save_defect(self, analysis_id: str, place: Place, note: str = "", findings: Sequence[int] = ()) -> Defect:
        """Save findings by their position in the analysis, or the main one. The answer is the most urgent one.

        Safe to repeat: what the server already made from this analysis is not made again.
        """
        body = {
            "analysisId": analysis_id,
            "location": {"lat": place.lat, "lng": place.lng, "trackId": place.track, "kmMarker": place.km},
            "description": note,
            "source": "desktop",
            "detections": list(findings),
        }
        return _read(Defect.from_json, self._request("POST", "/defects", json=body))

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
