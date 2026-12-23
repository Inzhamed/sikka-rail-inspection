"""Settings, startup, errors, logs and the published API description."""

import json
import logging
import subprocess
import sys
import time

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from pymongo.errors import ServerSelectionTimeoutError

from app import main
from app.config import BACKEND_DIR, Settings
from app.logs import JsonFormatter
from app.main import create_app
from tests.conftest import SECRET, make_user, upload


def make_settings(**values) -> Settings:
    return Settings(_env_file=None, **{"jwt_secret": SECRET, **values})


@pytest.mark.parametrize(
    "values",
    [
        {"jwt_secret": ""},
        {"jwt_secret": "too-short"},
        {"jwt_secret": "change-me-in-production-please-use-a-long-random-value"},
        {"jwt_secret": "a" * 64},
        {"admin_email": "admin@example.com"},
        {"admin_password": "a-good-password"},
        {"admin_email": "admin@example.com", "admin_password": "change-me-now"},
        {"admin_email": "admin@example.com", "admin_password": "short"},
        {"admin_email": "admin@example.com", "admin_password": "p4" * 37},
    ],
)
def test_unsafe_settings_stop_the_server_without_printing_them(values):
    with pytest.raises(ValidationError) as error:
        make_settings(**values)
    for value in values.values():
        assert not value or value not in str(error.value)


def test_a_secret_is_required(monkeypatch):
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


ADMIN = {"admin_email": " Boss@Example.com ", "admin_password": "a-good-password"}


def test_the_first_admin_is_created_once(db):
    for _ in range(2):
        main.ensure_admin(db, make_settings(**ADMIN))
    assert [(u["email"], u["role"]) for u in db.users.find()] == [("boss@example.com", "admin")]


def test_a_technician_is_never_promoted_by_the_admin_settings(settings, db, pipeline):
    make_user(db, email="boss@example.com")
    settings = settings.model_copy(update={"admin_email": "boss@example.com", "admin_password": "a-good-password"})
    with TestClient(create_app(settings=settings, db=db, load_pipeline=lambda _: pipeline)) as client:
        assert client.get("/api/ready").status_code == 200
    assert [u["role"] for u in db.users.find()] == ["technician"]


def test_the_server_starts_without_its_database_and_recovers(settings, db, pipeline, monkeypatch):
    reachable = False
    real = main.ensure_indexes

    def ensure_indexes(database):
        if not reachable:
            raise ServerSelectionTimeoutError("no answer")
        real(database)

    monkeypatch.setattr(main, "ensure_indexes", ensure_indexes)
    monkeypatch.setattr(main, "DATABASE_GRACE_SECONDS", 0.05)
    monkeypatch.setattr(main, "DATABASE_RETRY_SECONDS", 0.05)
    with TestClient(create_app(settings=settings, db=db, load_pipeline=lambda _: pipeline)) as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/ready").json() == {"ready": False, "database": False, "models": True}
        login = client.post("/api/auth/login", json={"email": "a@example.com", "password": "x"})
        assert login.status_code == 503
        assert "Retry-After" in login.headers

        reachable = True
        # By time and not by number of requests: creating the indexes is slower on a busy computer.
        give_up = time.monotonic() + 20
        while (ready := client.get("/api/ready")).status_code != 200 and time.monotonic() < give_up:
            time.sleep(0.02)
        assert ready.json() == {"ready": True, "database": True, "models": True}


def test_losing_the_database_later_is_a_503(client, app, monkeypatch):
    def fail(*_, **__):
        raise ServerSelectionTimeoutError("mongodb://user:secret@host timed out")

    # Undone before the end of the test, because removing the test database needs these too.
    with monkeypatch.context() as patch:
        patch.setattr(type(app.state.db.users), "find_one", fail)
        patch.setattr(type(app.state.db), "command", fail)
        response = client.post("/api/auth/login", json={"email": "a@example.com", "password": "x"})
        ready = client.get("/api/ready")
    assert response.status_code == ready.status_code == 503
    assert "Retry-After" in response.headers
    assert "secret" not in response.text


def test_not_ready_without_models(client, app):
    app.state.pipeline = None
    response = client.get("/api/ready")
    assert response.status_code == 503
    assert response.json() == {"ready": False, "database": True, "models": False}


def lines(caplog) -> list[dict]:
    return [json.loads(JsonFormatter().format(r)) for r in caplog.records if r.name.startswith("sikka")]


def test_each_request_is_logged_with_its_id_and_timings(client, tech_headers, caplog):
    caplog.set_level(logging.INFO)
    response = upload(client, tech_headers)

    [line] = lines(caplog)
    assert line["request_id"] == response.headers["X-Request-ID"]
    assert (line["method"], line["path"], line["status"]) == ("POST", "/api/analyses", 201)
    assert line["duration_ms"] >= line["inference_ms"]["total"] >= 0
    assert set(line["inference_ms"]) == {"queue", "rail", "defects", "total"}


def test_logs_contain_no_personal_data(client, db, technician, caplog):
    caplog.set_level(logging.INFO)
    login = client.post("/api/auth/login", json={"email": technician["email"], "password": "hunter2-hunter2"})
    image = client.get(f"/api/images/{'a' * 32}?token=abc")
    assert (login.status_code, image.status_code) == (401, 404)

    text = json.dumps(lines(caplog))
    assert "/api/images/{image_id}" in text
    for private in (technician["email"], "hunter2", "a" * 32, "abc", "testclient"):
        assert private not in text


EMAIL = "someone@example.com"


def test_an_unexpected_error_is_a_clean_500(client, app, settings, tech_headers, pipeline, caplog, monkeypatch):
    def broken(*_, **__):
        raise RuntimeError(f"{EMAIL} broke it")

    monkeypatch.setattr(pipeline, "analyze", broken)
    response = upload(client, tech_headers | {"Origin": settings.cors_origins[0]})
    assert response.status_code == 500
    assert response.json() == {"detail": "Something went wrong on the server"}
    assert response.headers["Access-Control-Allow-Origin"] == settings.cors_origins[0]
    error = next(line for line in lines(caplog) if line["level"] == "error")
    assert error["request_id"] == response.headers["X-Request-ID"]
    assert error["error"] == "RuntimeError"
    assert EMAIL not in json.dumps(error)


def test_browsers_may_read_the_headers_clients_need(client, settings):
    response = client.get("/api/health", headers={"Origin": settings.cors_origins[0]})
    exposed = {h.strip() for h in response.headers["Access-Control-Expose-Headers"].split(",")}
    assert exposed == {"Retry-After", "X-Request-ID"}


def test_errors_are_one_sentence(client):
    response = client.post("/api/auth/login", json={"email": "a"})
    assert response.status_code == 422
    assert response.json() == {"detail": "password: Field required"}
    broken = client.post("/api/auth/login", content=b"{", headers={"Content-Type": "application/json"})
    assert broken.status_code == 422
    assert isinstance(broken.json()["detail"], str)
    surrogate = b'{"email": "\\ud800", "password": "x"}'
    response = client.post("/api/auth/login", content=surrogate, headers={"Content-Type": "application/json"})
    assert response.status_code in (401, 422)


def test_openapi_json_is_up_to_date():
    script = BACKEND_DIR / "scripts" / "export_openapi.py"
    result = subprocess.run([sys.executable, str(script), "--check"], capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
