import io
import os
import threading
import uuid

import bcrypt
import mongomock
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pymongo import MongoClient

from app.config import Settings
from app.db import utcnow
from app.inference.pipeline import AnalysisResult, FoundObject
from app.main import create_app
from app.security import hash_password

PASSWORD = "password123"
SECRET = "test-key-that-is-long-enough-for-hs256"
MONGO_URI = os.environ.get("SIKKA_TEST_MONGO_URI")
MONGO_PREFIX = os.environ.get("SIKKA_TEST_MONGO_PREFIX", "sikka_test_")

# The in-memory MongoDB cannot reproduce races and does not enforce everything a real one does.
needs_mongo = pytest.mark.skipif(not MONGO_URI, reason="set SIKKA_TEST_MONGO_URI to run against a real MongoDB")


@pytest.fixture(autouse=True)
def fast_password_hashing(monkeypatch):
    gensalt = bcrypt.gensalt
    monkeypatch.setattr("app.security.bcrypt.gensalt", lambda: gensalt(rounds=4))


class FakePipeline:
    """Stands in for the ONNX models; tests choose what it 'detects' and can hold it busy."""

    def __init__(self) -> None:
        self.detections = [("Squats", 0.91, (0.1, 0.1, 0.4, 0.4))]
        self.photo_problems: list[str] = []
        self.calls: list[str] = []
        self.sizes: list[tuple[int, int]] = []
        self.may_finish = threading.Event()
        self.may_finish.set()
        self.running = self.most_running = 0

    def analyze(self, photo: Image.Image, rail_crop: str = "auto") -> AnalysisResult:
        self.running += 1
        self.most_running = max(self.most_running, self.running)
        self.may_finish.wait(timeout=20)
        self.running -= 1
        self.calls.append(rail_crop)
        self.sizes.append(photo.size)
        return AnalysisResult(
            detections=[FoundObject(*found) for found in self.detections],
            rail_detection="cropped",
            rail_confidence=0.8,
            rail_box=(0.0, 0.25, 1.0, 0.75),
            rotated=True,
            photo_problems=self.photo_problems,
            rail_ms=1.0,
            defects_ms=2.0,
        )


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        _env_file=None,
        jwt_secret=SECRET,
        mongo_db="test",
        models_dir=tmp_path,
        demo_enabled=True,
        demo_analyses_per_hour=5,
        client_ip_header="X-Test-Client-IP",
    )


@pytest.fixture
def db():
    """In memory by default; a throwaway database on a real server when SIKKA_TEST_MONGO_URI is set."""
    if not MONGO_URI:
        yield mongomock.MongoClient(tz_aware=True)["test"]
        return
    with MongoClient(MONGO_URI, tz_aware=True) as mongo:
        name = f"{MONGO_PREFIX}{uuid.uuid4().hex[:12]}"
        yield mongo[name]
        mongo.drop_database(name)


@pytest.fixture
def pipeline() -> FakePipeline:
    return FakePipeline()


@pytest.fixture
def app(settings, db, pipeline):
    return create_app(settings=settings, db=db, load_pipeline=lambda _: pipeline)


@pytest.fixture
def client(app):
    with TestClient(app) as test_client:
        yield test_client


def make_user(db, role: str = "technician", email: str = "tech@example.com", name: str = "Tech One") -> dict:
    document = {
        "name": name,
        "email": email,
        "password_hash": hash_password(PASSWORD),
        "role": role,
        "created_at": utcnow(),
    }
    document["_id"] = db.users.insert_one(document).inserted_id
    return document


def auth_headers(client: TestClient, email: str, password: str = PASSWORD) -> dict:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['accessToken']}"}


def demo_headers(client: TestClient) -> dict:
    response = client.post("/api/auth/demo")
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['accessToken']}"}


@pytest.fixture
def admin(db) -> dict:
    return make_user(db, role="admin", email="admin@example.com", name="Admin")


@pytest.fixture
def technician(db) -> dict:
    return make_user(db)


@pytest.fixture
def admin_headers(client, admin) -> dict:
    return auth_headers(client, admin["email"])


@pytest.fixture
def tech_headers(client, technician) -> dict:
    return auth_headers(client, technician["email"])


def image_bytes(size: tuple[int, int] = (96, 64), fmt: str = "PNG", mode: str = "RGB", **options) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, (128, 120, 110)).convert(mode).save(buffer, format=fmt, **options)
    return buffer.getvalue()


def upload(client: TestClient, headers: dict, data: bytes | None = None, **form):
    files = {"image": ("rail.png", data if data is not None else image_bytes(), "image/png")}
    return client.post("/api/analyses", headers=headers, files=files, data=form)


LOCATION = {"lat": 36.7538, "lng": 3.0588, "trackId": "DZ-01", "kmMarker": 12.4}


def save_defect(client: TestClient, headers: dict, **extra) -> dict:
    analysis = upload(client, headers)
    assert analysis.status_code == 201, analysis.text
    response = client.post(
        "/api/defects", headers=headers, json={"analysisId": analysis.json()["id"], "location": LOCATION, **extra}
    )
    assert response.status_code == 201, response.text
    return response.json()
