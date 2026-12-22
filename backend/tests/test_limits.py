import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.middleware import JSON_BODY_BYTES
from app.rate_limit import RateLimiter, client_ip
from tests.conftest import PASSWORD, demo_headers, upload


def refused(limiter: RateLimiter, key: str) -> bool:
    try:
        limiter.hit(key)
    except HTTPException as error:
        assert error.status_code == 429
        assert int(error.headers["Retry-After"]) > 0
        return True
    return False


def test_limiter_counts_each_key_apart_and_forgets_after_the_window(monkeypatch):
    now = 1000.0
    monkeypatch.setattr("app.rate_limit.time.monotonic", lambda: now)
    limiter = RateLimiter(limit=2, window_seconds=60)
    assert [refused(limiter, "a") for _ in range(3)] == [False, False, True]
    assert not refused(limiter, "b")
    now += 60
    assert not refused(limiter, "a")


def test_a_limit_of_zero_refuses_everything():
    assert refused(RateLimiter(limit=0, window_seconds=60), "a")


def test_limiter_memory_is_bounded(monkeypatch):
    now = 1000.0
    monkeypatch.setattr("app.rate_limit.time.monotonic", lambda: now)
    limiter = RateLimiter(limit=2, window_seconds=60, max_keys=100)
    for i in range(1000):
        limiter.hit(str(i))
    assert len(limiter._hits) <= 101
    now += 60
    limiter.hit("later")
    assert len(limiter._hits) == 1


def request_from(settings, headers: list[tuple[str, str]], peer: str = "10.0.0.9") -> Request:
    class App:
        class state:  # noqa: N801
            pass

    App.state.settings = settings
    raw = [(name.lower().encode(), value.encode()) for name, value in headers]
    return Request({"type": "http", "headers": raw, "client": (peer, 1234), "app": App})


def test_forwarding_headers_are_ignored_by_default(settings):
    settings.client_ip_header = ""
    spoofed = [("X-Forwarded-For", "1.2.3.4"), ("CF-Connecting-IP", "1.2.3.4"), ("X-Real-IP", "1.2.3.4")]
    assert client_ip(request_from(settings, spoofed)) == "10.0.0.9"


@pytest.mark.parametrize(
    ("hops", "headers", "expected"),
    [
        (1, ["203.0.113.7"], "203.0.113.7"),
        # What the visitor wrote comes first; what the proxies added comes last.
        (1, ["1.2.3.4, 203.0.113.7"], "203.0.113.7"),
        (2, ["1.2.3.4, 203.0.113.7, 172.16.0.1"], "203.0.113.7"),
        (1, ["1.2.3.4", "203.0.113.7"], "203.0.113.7"),
        # Missing, too short or unreadable: fall back to the connection.
        (1, [], "10.0.0.9"),
        (3, ["1.2.3.4"], "10.0.0.9"),
        (1, ["nonsense"], "10.0.0.9"),
        # One IPv6 customer has a whole /64.
        (1, ["2001:db8:1:2:aaaa::1"], "2001:db8:1:2::/64"),
        (1, ["::ffff:203.0.113.7"], "203.0.113.7"),
    ],
)
def test_the_configured_header_is_read_from_the_right(settings, hops, headers, expected):
    settings.client_ip_header, settings.client_ip_hops = "X-Forwarded-For", hops
    assert client_ip(request_from(settings, [("X-Forwarded-For", h) for h in headers])) == expected


def test_spoofed_headers_do_not_escape_the_login_limit(client, technician):
    codes = [
        client.post(
            "/api/auth/login",
            headers={"X-Forwarded-For": f"1.2.3.{i}", "CF-Connecting-IP": f"1.2.3.{i}"},
            json={"email": technician["email"], "password": "wrong"},
        ).status_code
        for i in range(21)
    ]
    assert codes == [401] * 20 + [429]


def test_demo_visitors_cannot_block_staff_logins(client, technician):
    codes = [client.post("/api/auth/demo").status_code for _ in range(31)]
    assert codes == [200] * 30 + [429]
    login = client.post("/api/auth/login", json={"email": technician["email"], "password": PASSWORD})
    assert login.status_code == 200


def test_demo_analyses_are_limited_per_address(client, settings):
    visitor = demo_headers(client)
    for _ in range(settings.demo_analyses_per_hour):
        assert upload(client, visitor).status_code == 201
    blocked = upload(client, visitor)
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers
    # A new demo session is not a new visitor, but another address is.
    assert upload(client, demo_headers(client)).status_code == 429
    assert upload(client, visitor | {"X-Test-Client-IP": "203.0.113.7"}).status_code == 201


def test_all_demo_visitors_share_a_daily_budget(client, app):
    app.state.demo_total_limiter.limit = 3
    visitor = demo_headers(client)
    codes = [upload(client, visitor | {"X-Test-Client-IP": f"203.0.113.{i}"}).status_code for i in range(4)]
    assert codes == [201, 201, 201, 429]


def test_staff_are_not_limited_by_the_demo_budget(client, app, tech_headers):
    app.state.demo_total_limiter.limit = app.state.demo_limiter.limit = 0
    assert upload(client, tech_headers).status_code == 201


def test_an_oversized_upload_is_refused_from_its_declared_length(client, app, settings):
    # Without a token: the size is checked before anything else, and nothing is parsed.
    too_long = settings.max_upload_mb * 1024**2 + 100_000
    response = client.post(
        "/api/analyses", headers={"Content-Length": str(too_long), "Origin": settings.cors_origins[0]}, content=b"x"
    )
    assert response.status_code == 413
    assert "10 MB" in response.json()["detail"]
    assert response.headers["Access-Control-Allow-Origin"] == settings.cors_origins[0]


def test_an_oversized_streamed_upload_is_cut_off(client, tech_headers):
    head = b'--x\r\nContent-Disposition: form-data; name="image"; filename="a.jpg"\r\n\r\n'

    def body():
        yield head
        for _ in range(12):
            yield b"0" * 1024**2

    response = client.post(
        "/api/analyses",
        headers=tech_headers | {"Content-Type": "multipart/form-data; boundary=x"},
        content=body(),
    )
    assert response.status_code == 413


def test_other_requests_have_a_much_smaller_limit(client):
    response = client.post("/api/auth/login", json={"email": "a", "password": "x" * JSON_BODY_BYTES})
    assert response.status_code == 413


def test_a_photo_of_exactly_the_maximum_size_passes(client, tech_headers, settings):
    settings.max_upload_mb = 10
    data = b"0" * (10 * 1024**2)
    assert upload(client, tech_headers, data=data).status_code == 415, "accepted by size, then found not to be an image"
    assert upload(client, tech_headers, data=data + b"0").status_code == 413
