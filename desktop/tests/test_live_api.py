"""Integration test against a running API: set RVG_TEST_SERVER=http://localhost:8000/api to enable."""

import os
from pathlib import Path

import pytest
from rail_inspector.api import ApiError, RailViewClient

SERVER = os.environ.get("RVG_TEST_SERVER")
SAMPLE = Path(__file__).resolve().parents[2] / "frontend" / "public" / "samples" / "squats-1.jpg"

pytestmark = pytest.mark.skipif(not SERVER, reason="RVG_TEST_SERVER not set")


def test_demo_analyse_and_save():
    client = RailViewClient(SERVER)
    session = client.login_demo()
    assert session.user["role"] == "demo"

    analysis = client.analyze(SAMPLE)
    assert analysis["verdict"] == "defect"
    assert client.image(analysis["annotatedImageId"]).startswith(b"\xff\xd8")

    defect = client.save_defect(analysis["id"], 36.75, 3.06, "DZ-TEST", 1.5, "desktop integration test")
    assert defect["source"] == "desktop"
    assert defect["isDemo"] is True


def test_bad_credentials_raise_readable_error():
    with pytest.raises(ApiError, match="Invalid email or password"):
        RailViewClient(SERVER).login("nobody@example.com", "wrong-password")


def test_unreachable_server():
    with pytest.raises(ApiError, match="Cannot reach the server"):
        RailViewClient("http://127.0.0.1:9/api", timeout=2).login_demo()
