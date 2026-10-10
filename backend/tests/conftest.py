import io

import mongomock
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.db import utcnow
from app.inference.pipeline import AnalysisResult, FoundObject, draw_detections
from app.main import create_app
from app.security import hash_password

PASSWORD = "password123"


class FakePipeline:
    """Stands in for the ONNX models; tests choose what it 'detects'."""

    def __init__(self) -> None:
        self.detections: list[tuple[str, float, tuple[int, int, int, int]]] = [("Squats", 0.91, (10, 10, 40, 40))]
        self.calls: list[str] = []

    def analyze(self, image: Image.Image, rail_crop: str = "auto") -> AnalysisResult:
        self.calls.append(rail_crop)
        found = [FoundObject(label, conf, box) for label, conf, box in self.detections]
        roi = image.copy()
        return AnalysisResult(
            original=image,
            roi=roi,
            annotated=draw_detections(roi, found),
            rail_detection="skipped",
            rail_confidence=None,
            rail_box=None,
            rotated=False,
            detections=found,
            timings_ms={"rail": 0.0, "defects": 1.0, "total": 1.0},
        )


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        _env_file=None,
        jwt_secret="test-secret-key-that-is-long-enough-for-hs256",
        mongo_db="test",
        models_dir=tmp_path,
        demo_enabled=True,
        demo_analyses_per_hour=3,
    )


@pytest.fixture
def db():
    return mongomock.MongoClient(tz_aware=True)["test"]


@pytest.fixture
def pipeline() -> FakePipeline:
    return FakePipeline()


@pytest.fixture
def client(settings, db, pipeline):
    app = create_app(settings=settings, db=db, load_pipeline=lambda _: pipeline)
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


def image_bytes(size: tuple[int, int] = (96, 64), fmt: str = "PNG") -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, (128, 120, 110)).save(buffer, format=fmt)
    return buffer.getvalue()


def upload(client: TestClient, headers: dict, data: bytes | None = None, **form) -> dict:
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
