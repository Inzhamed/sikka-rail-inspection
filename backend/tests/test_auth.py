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
    token = tech_headers["Authorization"]
    assert client.get("/api/auth/me", headers={"Authorization": token[:-2] + "xx"}).status_code == 401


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
    assert client.get("/api/health").json()["modelsLoaded"] is True
    meta = client.get("/api/meta").json()
    assert meta["demoEnabled"] is True
    assert {c["label"] for c in meta["classes"]} == {"Healthy", "Joint", "SSquats", "Squats"}


def test_password_hashes_never_leave_the_api(client, admin_headers, technician):
    for path in ["/api/users", "/api/auth/me"]:
        assert "password" not in client.get(path, headers=admin_headers).text.lower()
    login = client.post("/api/auth/login", json={"email": technician["email"], "password": PASSWORD})
    assert "password" not in login.text.lower()
    assert auth_headers(client, technician["email"])
