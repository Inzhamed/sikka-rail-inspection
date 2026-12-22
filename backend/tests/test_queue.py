import time
from concurrent.futures import ThreadPoolExecutor

from tests.conftest import demo_headers, upload


def wait_until(condition, seconds: float = 10) -> None:
    deadline = time.monotonic() + seconds
    while not condition():
        assert time.monotonic() < deadline, "timed out"
        time.sleep(0.01)


def test_a_burst_is_inspected_one_photo_at_a_time_and_the_rest_is_turned_away(client, tech_headers, pipeline):
    pipeline.may_finish.clear()
    with ThreadPoolExecutor(12) as visitors:
        requests = [visitors.submit(upload, client, tech_headers) for _ in range(12)]
        try:
            # One running and eight waiting; the other three are refused without having to wait.
            wait_until(lambda: sum(r.done() for r in requests) == 3)
            assert client.get("/api/health").status_code == 200
            assert client.get("/api/auth/me", headers=tech_headers).status_code == 200
        finally:
            pipeline.may_finish.set()
        responses = [r.result() for r in requests]

    assert sorted(r.status_code for r in responses) == [201] * 9 + [503] * 3
    assert pipeline.most_running == 1
    refused = next(r for r in responses if r.status_code == 503)
    assert int(refused.headers["Retry-After"]) > 0
    assert max(r.json()["timingsMs"]["queue"] for r in responses if r.status_code == 201) > 0
    # The line is empty again afterwards.
    assert upload(client, tech_headers).status_code == 201


def test_being_turned_away_does_not_use_up_the_demo_quota(client, app, settings, pipeline):
    visitor = demo_headers(client)
    app.state.queue._capacity = 0
    for _ in range(settings.demo_analyses_per_hour + 1):
        assert upload(client, visitor).status_code == 503
    app.state.queue._capacity = 1
    assert upload(client, visitor).status_code == 201


def test_a_failed_inspection_frees_its_place(client, app, tech_headers):
    app.state.queue._capacity = 1
    for _ in range(3):
        assert upload(client, tech_headers, data=b"not an image").status_code == 415
    assert upload(client, tech_headers).status_code == 201
