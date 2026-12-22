import bcrypt
import jwt
import pytest

from tests.conftest import PASSWORD, auth_headers, demo_headers


def test_login_returns_token_and_public_user_fields(client, technician):
    response = client.post("/api/auth/login", json={"email": "TECH@example.com ", "password": PASSWORD})

    assert response.status_code == 200
    body = response.json()
    assert body["tokenType"] == "bearer"
    assert body["user"] == {
        "id": str(technician["_id"]),
        "name": "Tech One",
        "email": "tech@example.com",
        "role": "technician",
        "createdAt": body["user"]["createdAt"],
    }


def test_login_with_wrong_password_is_rejected(client, technician):
    response = client.post("/api/auth/login", json={"email": technician["email"], "password": "nope"})
    assert response.status_code == 401


@pytest.mark.parametrize("path", ["/api/auth/me", "/api/defects", "/api/reports", "/api/users"])
def test_api_requires_a_token(client, path):
    assert client.get(path).status_code == 401


def test_tampered_token_is_rejected(client, tech_headers):
    token = tech_headers["Authorization"].removeprefix("Bearer ")
    claims = jwt.decode(token, options={"verify_signature": False})
    forged = jwt.encode(claims, "another-key-that-is-long-enough-for-hs256", algorithm="HS256")
    unsigned = jwt.encode(claims, None, algorithm="none")
    for bad in (forged, unsigned, "nonsense"):
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {bad}"}).status_code == 401


def test_an_unknown_email_takes_as_long_as_a_wrong_password(client, technician, monkeypatch):
    checked = []
    real = bcrypt.checkpw
    monkeypatch.setattr("app.security.bcrypt.checkpw", lambda *args: checked.append(args) or real(*args))
    for email in (technician["email"], "nobody@example.com"):
        response = client.post("/api/auth/login", json={"email": email, "password": "wrong"})
        assert (response.status_code, response.json()["detail"]) == (401, "Invalid email or password")
    assert len(checked) == 2


def test_an_account_without_a_password_cannot_log_in(client, db, technician):
    db.users.update_one({"_id": technician["_id"]}, {"$unset": {"password_hash": ""}})
    response = client.post("/api/auth/login", json={"email": technician["email"], "password": PASSWORD})
    assert response.status_code == 401


@pytest.mark.parametrize("change", [{"password": "another-pass"}, {"role": "admin"}])
def test_a_new_password_or_role_ends_open_sessions(client, admin_headers, technician, tech_headers, change):
    url = f"/api/users/{technician['_id']}"
    assert client.patch(url, headers=admin_headers, json={"name": "Renamed"}).status_code == 200
    assert client.get("/api/auth/me", headers=tech_headers).status_code == 200
    assert client.patch(url, headers=admin_headers, json=change).status_code == 200
    assert client.get("/api/auth/me", headers=tech_headers).status_code == 401
    assert auth_headers(client, technician["email"], change.get("password", PASSWORD))


def test_token_of_deleted_user_stops_working(client, db, technician, tech_headers):
    assert client.get("/api/auth/me", headers=tech_headers).status_code == 200
    db.users.delete_one({"_id": technician["_id"]})
    assert client.get("/api/auth/me", headers=tech_headers).status_code == 401


def test_demo_login_gives_a_demo_identity(client):
    me = client.get("/api/auth/me", headers=demo_headers(client))
    assert me.status_code == 200
    assert me.json()["role"] == "demo"


def test_demo_access_can_be_disabled(client, settings):
    headers = demo_headers(client)
    settings.demo_enabled = False
    assert client.post("/api/auth/demo").status_code == 404
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_login_is_rate_limited(client, technician):
    for _ in range(20):
        client.post("/api/auth/login", json={"email": technician["email"], "password": "wrong"})
    response = client.post("/api/auth/login", json={"email": technician["email"], "password": PASSWORD})
    assert response.status_code == 429
    assert "Retry-After" in response.headers


def test_health_and_meta_are_public(client):
    assert client.get("/api/health").json() == {"status": "ok", "version": "2.0.0"}
    meta = client.get("/api/meta").json()
    assert meta["demoEnabled"] is True
    assert {c["label"] for c in meta["classes"]} == {"Healthy", "Joint", "SSquats", "Squats"}


def test_password_hashes_never_leave_the_api(client, admin_headers, technician):
    for path in ["/api/users", "/api/auth/me"]:
        assert "password" not in client.get(path, headers=admin_headers).text.lower()
    login = client.post("/api/auth/login", json={"email": technician["email"], "password": PASSWORD})
    assert "password" not in login.text.lower()
    assert auth_headers(client, technician["email"])
