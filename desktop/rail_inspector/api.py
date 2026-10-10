"""Small client for the Rail View Guardian API, independent of the UI."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import httpx

DEFAULT_SERVER = "http://localhost:8000/api"


class ApiError(Exception):
    pass


@dataclass
class Session:
    server: str
    token: str
    user: dict


def _detail(response: httpx.Response) -> str:
    try:
        detail = response.json().get("detail")
    except ValueError:
        detail = None
    if isinstance(detail, list) and detail:
        detail = detail[0].get("msg")
    return str(detail or f"HTTP {response.status_code}")


class RailViewClient:
    def __init__(self, server: str = DEFAULT_SERVER, timeout: float = 90.0) -> None:
        self.server = server.rstrip("/")
        self._http = httpx.Client(timeout=timeout)
        self.session: Session | None = None

    def _request(self, method: str, path: str, **kwargs) -> httpx.Response:
        headers = kwargs.pop("headers", {})
        if self.session:
            headers["Authorization"] = f"Bearer {self.session.token}"
        try:
            response = self._http.request(method, f"{self.server}{path}", headers=headers, **kwargs)
        except httpx.HTTPError as error:
            raise ApiError(f"Cannot reach the server at {self.server} ({error.__class__.__name__})") from error
        if response.status_code >= 400:
            raise ApiError(_detail(response))
        return response

    def _start(self, response: httpx.Response) -> Session:
        body = response.json()
        self.session = Session(self.server, body["accessToken"], body["user"])
        return self.session

    def login(self, email: str, password: str) -> Session:
        return self._start(self._request("POST", "/auth/login", json={"email": email, "password": password}))

    def login_demo(self) -> Session:
        return self._start(self._request("POST", "/auth/demo"))

    def analyze(self, image: Path, rail_crop: str = "auto") -> dict:
        with image.open("rb") as handle:
            files = {"image": (image.name, handle, "image/jpeg" if image.suffix.lower() != ".png" else "image/png")}
            return self._request("POST", "/analyses", files=files, data={"railCrop": rail_crop}).json()

    def image(self, image_id: str) -> bytes:
        return self._request("GET", f"/images/{image_id}").content

    def save_defect(
        self, analysis_id: str, lat: float, lng: float, track_id: str, km: float | None, notes: str
    ) -> dict:
        body = {
            "analysisId": analysis_id,
            "location": {"lat": lat, "lng": lng, "trackId": track_id, "kmMarker": km},
            "description": notes,
            "source": "desktop",
        }
        return self._request("POST", "/defects", json=body).json()
