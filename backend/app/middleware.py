"""Pure ASGI middleware, so nothing here buffers a request or response body."""

import asyncio
import logging
import time
import uuid

from fastapi import HTTPException, status
from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger("sikka.request")

# The longest valid JSON body is a report: about 8,000 characters, 12 bytes each when fully escaped.
JSON_BODY_BYTES = 128 * 1024
# Room for the multipart boundaries and the railCrop field around the photo.
MULTIPART_OVERHEAD_BYTES = 16 * 1024
# A stalled connection holds memory and one of the few upload places. The longest wait for the next
# piece of a body, and for all of it: 10 MB in two minutes needs 0.7 Mbit/s.
BODY_STALL_SECONDS = 15
BODY_TOTAL_SECONDS = 120


class RequestLogMiddleware:
    """One log line per request, an X-Request-ID header, and a clean 500 when something breaks."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = uuid.uuid4().hex
        # Endpoints can add their own fields to this line through request.state.log.
        extra: dict = {}
        scope.setdefault("state", {})["log"] = extra
        started = time.perf_counter()
        status_code: int | None = None

        async def send_with_id(message: Message) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
                MutableHeaders(scope=message)["X-Request-ID"] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        except Exception:
            logger.exception("Unhandled error", extra={"fields": {"request_id": request_id}})
            if status_code is not None:
                raise  # too late for another response: let the server close the connection
            response = JSONResponse({"detail": "Something went wrong on the server"}, status_code=500)
            await response(scope, receive, send_with_id)
        finally:
            logger.info(
                "Request",
                extra={
                    "fields": {
                        "request_id": request_id,
                        "method": scope["method"],
                        "path": _path_pattern(scope),
                        "status": status_code,
                        "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                        **extra,
                    }
                },
            )


def _path_pattern(scope: Scope) -> str:
    """``/api/images/{image_id}`` rather than the id: knowing it is all it takes to open a private photo."""
    if "endpoint" not in scope:
        return "(no route)"
    path = scope["path"]
    for name, value in scope.get("path_params", {}).items():
        path = path.replace(str(value), f"{{{name}}}")
    return path


class BodyLimitMiddleware:
    """Refuse bodies that are too large, before they are written to disk, or too slow."""

    def __init__(self, app: ASGIApp, max_upload_bytes: int, upload_path: str) -> None:
        self.app = app
        self.upload_path = upload_path
        self.max_upload_bytes = max_upload_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        upload = scope["path"].rstrip("/") == self.upload_path
        limit = self.max_upload_bytes + MULTIPART_OVERHEAD_BYTES if upload else JSON_BODY_BYTES
        detail = f"Images must be under {self.max_upload_bytes // 1024**2} MB" if upload else "The request is too large"

        declared = Headers(scope=scope).get("content-length", "")
        if declared.isdigit() and int(declared) > limit:
            response = JSONResponse({"detail": detail}, status_code=status.HTTP_413_CONTENT_TOO_LARGE)
            await response(scope, receive, send)
            return

        received, complete = 0, False
        deadline = time.monotonic() + BODY_TOTAL_SECONDS

        async def counted_receive() -> Message:
            nonlocal received, complete
            if complete:  # what follows is only the news that the client has left, whenever that is
                return await receive()
            try:
                async with asyncio.timeout(min(BODY_STALL_SECONDS, deadline - time.monotonic())):
                    message = await receive()
            except TimeoutError:
                raise HTTPException(
                    status_code=status.HTTP_408_REQUEST_TIMEOUT, detail="The upload was too slow, please try again"
                ) from None
            complete = not message.get("more_body", False)
            received += len(message.get("body", b""))
            if received > limit:
                # Raised inside whatever reads the body, so FastAPI turns it into the response.
                raise HTTPException(status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail=detail)
            return message

        await self.app(scope, counted_receive, send)
