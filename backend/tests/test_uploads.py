"""Hostile uploads: what the server reads, for how long, and for whom. Talks ASGI directly to control the timing."""

import asyncio
import json

import pytest

from tests.conftest import demo_headers, image_bytes

HEAD = b'--b\r\nContent-Disposition: form-data; name="image"; filename="a.jpg"\r\n\r\n'


class Upload:
    """One POST to /api/analyses whose body arrives when the test says so."""

    def __init__(self, app, headers: dict) -> None:
        self.app = app
        self.incoming: asyncio.Queue[dict] = asyncio.Queue()
        self.reads = 0
        self.status: int | None = None
        self.headers: dict[str, str] = {}
        self.body = b""
        sent = {"content-type": "multipart/form-data; boundary=b", **headers}
        self.scope = {
            "type": "http",
            "method": "POST",
            "path": "/api/analyses",
            "raw_path": b"/api/analyses",
            "query_string": b"",
            "headers": [(k.lower().encode(), v.encode()) for k, v in sent.items()],
            "client": ("127.0.0.1", 1),
            "server": ("test", 80),
            "scheme": "http",
            "http_version": "1.1",
            "root_path": "",
        }

    def start(self) -> asyncio.Task:
        return asyncio.create_task(self.app(self.scope, self._receive, self._send))

    def write(self, data: bytes, last: bool = False) -> None:
        self.incoming.put_nowait({"type": "http.request", "body": data, "more_body": not last})

    def photo(self) -> None:
        self.write(HEAD + image_bytes() + b"\r\n--b--\r\n", last=True)

    def hang_up(self) -> None:
        self.incoming.put_nowait({"type": "http.disconnect"})

    async def _receive(self) -> dict:
        self.reads += 1
        return await self.incoming.get()

    async def _send(self, message: dict) -> None:
        if message["type"] == "http.response.start":
            self.status = message["status"]
            self.headers = {k.decode().lower(): v.decode() for k, v in message["headers"]}
        else:
            self.body += message.get("body", b"")


async def until(condition, seconds: float = 5) -> None:
    async with asyncio.timeout(seconds):
        while not condition():
            await asyncio.sleep(0.005)


def refused_unread(app, headers: dict) -> Upload:
    """Send the headers only. A server that waits for the body would never answer."""

    async def run() -> Upload:
        upload = Upload(app, headers)
        async with asyncio.timeout(5):
            await upload.start()
        return upload

    return asyncio.run(run())


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer nonsense"}])
def test_nothing_is_read_from_a_visitor_without_a_session(client, app, headers):
    upload = refused_unread(app, headers)
    assert (upload.status, upload.reads) == (401, 0)


def test_nothing_is_read_when_the_queue_is_full(client, app, tech_headers):
    app.state.queue._capacity = 0
    upload = refused_unread(app, tech_headers)
    assert (upload.status, upload.reads) == (503, 0)
    assert int(upload.headers["retry-after"]) > 0


def test_nothing_is_read_when_the_quota_is_used_up(client, app):
    app.state.demo_limiter.limit = 0
    upload = refused_unread(app, demo_headers(client))
    assert (upload.status, upload.reads) == (429, 0)


def test_only_a_few_uploads_are_received_at_once(client, app, tech_headers):
    async def run() -> None:
        slow = [Upload(app, tech_headers) for _ in range(12)]
        tasks = [upload.start() for upload in slow]
        for upload in slow:
            upload.write(HEAD + b"x" * 1000)
        await until(lambda: all(upload.reads == 2 for upload in slow))

        extra = Upload(app, tech_headers)
        await asyncio.wait_for(extra.start(), 5)
        assert (extra.status, extra.reads) == (503, 0)
        assert int(extra.headers["retry-after"]) > 0

        slow[0].hang_up()
        await tasks[0]
        assert slow[0].status == 499, "a visitor who leaves is not a server error"
        late = Upload(app, tech_headers)
        late.photo()
        await asyncio.wait_for(late.start(), 5)
        assert late.status == 201, "the place is free again"
        for upload in slow[1:]:
            upload.hang_up()
        await asyncio.gather(*tasks)

    asyncio.run(run())


@pytest.mark.parametrize("drip", [False, True])
def test_a_body_that_does_not_arrive_is_given_up(client, app, tech_headers, monkeypatch, drip):
    monkeypatch.setattr("app.middleware.BODY_STALL_SECONDS", 0.2)
    monkeypatch.setattr("app.middleware.BODY_TOTAL_SECONDS", 0.6)

    async def run() -> Upload:
        upload = Upload(app, tech_headers)
        task = upload.start()
        upload.write(HEAD)
        while drip and not task.done():
            upload.write(b"x")  # a byte now and then never counts as a stall, only against the total
            await asyncio.sleep(0.05)
        await asyncio.wait_for(task, 5)
        return upload

    upload = asyncio.run(run())
    assert upload.status == 408
    assert isinstance(json.loads(upload.body)["detail"], str)


def test_a_waiting_photo_is_dropped_when_its_sender_leaves(client, app, tech_headers, pipeline):
    pipeline.may_finish.clear()

    async def run() -> None:
        first, second = Upload(app, tech_headers), Upload(app, tech_headers)
        tasks = []
        for upload in (first, second):
            upload.photo()
            tasks.append(upload.start())
            await until(lambda n=len(tasks): app.state.queue._pending == n)

        second.hang_up()
        await until(lambda: app.state.queue._pending == 1)
        await tasks[1]
        pipeline.may_finish.set()
        await tasks[0]
        assert (first.status, second.status) == (201, 499)

    asyncio.run(run())
    assert len(pipeline.calls) == 1


@pytest.mark.parametrize(
    ("form", "expected", "detail"),
    [
        ({"files": {"photo": b"x"}}, 422, "image: Field required"),
        ({"data": {"image": "text"}, "files": {"other": b"x"}}, 422, "image: Field required"),
        ({"json": {"image": "x"}}, 422, "image: Field required"),
        ({"files": {"image": image_bytes()}, "data": {"railCrop": "evil"}}, 422, "railCrop: "),
        ({"files": [("image", b"x"), ("image", b"x")]}, 400, "Too many files"),
        ({"files": {"image": b"x"}, "data": {"railCrop": "x" * 5000}}, 400, "exceeded maximum size"),
    ],
)
def test_malformed_forms_are_explained(client, tech_headers, form, expected, detail):
    response = client.post("/api/analyses", headers=tech_headers, **form)
    assert response.status_code == expected
    assert detail in response.json()["detail"]
