import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from tests.conftest import PASSWORD, auth_headers, demo_headers, make_user, needs_mongo


def test_only_admins_manage_users(client, tech_headers, admin_headers):
    assert client.get("/api/users", headers=tech_headers).status_code == 403
    assert client.post("/api/users", headers=tech_headers, json={}).status_code == 403
    assert client.get("/api/users", headers=admin_headers).status_code == 200


def test_admin_creates_user_who_can_log_in(client, admin_headers):
    response = client.post(
        "/api/users",
        headers=admin_headers,
        json={"name": " Sara ", "email": "Sara@Example.com", "password": "longpassword", "role": "technician"},
    )
    assert response.status_code == 201
    assert response.json()["email"] == "sara@example.com"
    assert response.json()["name"] == "Sara"
    assert auth_headers(client, "sara@example.com", "longpassword")


def test_duplicate_email_is_rejected(client, admin_headers, technician):
    response = client.post(
        "/api/users",
        headers=admin_headers,
        json={"name": "Copy", "email": technician["email"], "password": "longpassword"},
    )
    assert response.status_code == 409


@needs_mongo
def test_the_same_new_email_twice_at_once_gives_one_account(client, admin_headers):
    body = {"name": "Twin", "email": "twin@example.com", "password": "longpassword"}
    with ThreadPoolExecutor(6) as pool:
        jobs = [pool.submit(client.post, "/api/users", headers=admin_headers, json=body) for _ in range(6)]
        assert sorted(job.result().status_code for job in jobs) == [201] + [409] * 5


@pytest.mark.parametrize(
    ("password", "expected"),
    [("short", 422), ("a" * 72, 201), ("a" * 73, 422), ("\u00e9" * 36, 201), ("\u00e9" * 37, 422)],
)
def test_passwords_must_fit_bcrypt(client, admin_headers, password, expected):
    body = {"name": "A", "email": "a@example.com", "password": password}
    response = client.post("/api/users", headers=admin_headers, json=body)
    assert response.status_code == expected
    assert password not in response.text, "a refused password is not repeated in the answer"
    if expected == 201:
        assert auth_headers(client, "a@example.com", password)


def test_a_blank_name_is_rejected(client, tech_headers):
    assert client.patch("/api/users/me", headers=tech_headers, json={"name": "   "}).status_code == 422


def test_admin_cannot_delete_self_or_demote_last_admin(client, admin, admin_headers):
    assert client.delete(f"/api/users/{admin['_id']}", headers=admin_headers).status_code == 400
    response = client.patch(f"/api/users/{admin['_id']}", headers=admin_headers, json={"role": "technician"})
    assert response.status_code == 400


@pytest.mark.parametrize("actions", [("demote", "demote"), ("delete", "delete"), ("demote", "delete")])
def test_two_admins_cannot_remove_each_other_at_once(client, db, admin, admin_headers, monkeypatch, actions):
    other = make_user(db, role="admin", email="other@example.com")
    other_headers = auth_headers(client, other["email"])
    users = type(db.users)
    count, write, delete = users.count_documents, users.find_one_and_update, users.delete_one

    # Widen the gap between the check and the change, so that both requests are inside it together.
    def slow(real):
        return lambda *args, **kwargs: (time.sleep(0.2), real(*args, **kwargs))[1]

    def remove(action: str, headers: dict, target: dict) -> int:
        url = f"/api/users/{target['_id']}"
        if action == "delete":
            return client.delete(url, headers=headers).status_code
        return client.patch(url, headers=headers, json={"role": "technician"}).status_code

    with monkeypatch.context() as patch, ThreadPoolExecutor(2) as pool:
        for name, real in (("count_documents", count), ("find_one_and_update", write), ("delete_one", delete)):
            patch.setattr(users, name, slow(real))
        jobs = [
            pool.submit(remove, actions[0], admin_headers, other),
            pool.submit(remove, actions[1], other_headers, admin),
        ]
        codes = sorted(job.result() for job in jobs)
    assert db.users.count_documents({"role": "admin"}) == 1
    assert codes[0] in (200, 204) and codes[1] == 400


def test_admin_updates_and_deletes_user(client, admin_headers, technician):
    response = client.patch(
        f"/api/users/{technician['_id']}", headers=admin_headers, json={"name": "Renamed", "password": "newpassword1"}
    )
    assert response.json()["name"] == "Renamed"
    assert auth_headers(client, technician["email"], "newpassword1")

    assert client.delete(f"/api/users/{technician['_id']}", headers=admin_headers).status_code == 204
    assert client.delete(f"/api/users/{technician['_id']}", headers=admin_headers).status_code == 404
    assert client.patch("/api/users/not-an-id", headers=admin_headers, json={}).status_code == 404


def test_user_updates_own_profile_and_password(client, tech_headers, technician):
    response = client.patch("/api/users/me", headers=tech_headers, json={"name": "New Name"})
    assert response.json()["name"] == "New Name"

    wrong = client.post(
        "/api/users/me/password", headers=tech_headers, json={"currentPassword": "bad", "newPassword": "another-pass"}
    )
    assert wrong.status_code == 400
    ok = client.post(
        "/api/users/me/password",
        headers=tech_headers,
        json={"currentPassword": PASSWORD, "newPassword": "another-pass"},
    )
    assert ok.status_code == 204
    assert client.get("/api/auth/me", headers=tech_headers).status_code == 401, "the old session has ended"
    assert auth_headers(client, technician["email"], "another-pass")


def test_profile_email_must_stay_unique(client, tech_headers, admin):
    response = client.patch("/api/users/me", headers=tech_headers, json={"email": admin["email"]})
    assert response.status_code == 409


def test_demo_visitor_cannot_touch_accounts(client):
    headers = demo_headers(client)
    assert client.get("/api/users", headers=headers).status_code == 403
    assert client.patch("/api/users/me", headers=headers, json={"name": "x"}).status_code == 403
