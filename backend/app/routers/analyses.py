import asyncio
import time
import uuid
from collections.abc import Awaitable, Iterator
from contextlib import contextmanager
from datetime import timedelta
from typing import BinaryIO, TypeVar, get_args

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from starlette.datastructures import FormData, UploadFile
from starlette.requests import ClientDisconnect

from app.db import utcnow
from app.deps import AppSettings, Db
from app.images import PHOTO_BYTES, PHOTO_SIDE, THUMBNAIL_BYTES, THUMBNAIL_SIDE, encode_jpeg, save_images
from app.inference.photo import BadPhotoSize, NotAnImage, read_photo
from app.inference.pipeline import InspectionPipeline, RailCropMode
from app.inference.queue import QueueFull
from app.rate_limit import client_ip
from app.schemas import AnalysisOut, ErrorOut, analysis_out
from app.security import InspectorUser

router = APIRouter(prefix="/analyses", tags=["analyses"])

T = TypeVar("T")

# About the time a small server needs for one or two photos.
BUSY_RETRY_SECONDS = 10

FORM_SCHEMA = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "required": ["image"],
                    "properties": {
                        "image": {
                            "type": "string",
                            "contentMediaType": "application/octet-stream",
                            "format": "binary",
                            "title": "Image",
                        },
                        "railCrop": {
                            "type": "string",
                            "enum": list(get_args(RailCropMode)),
                            "default": "auto",
                            "title": "Railcrop",
                        },
                    },
                }
            }
        },
    }
}


def busy() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Many photos are being inspected right now, please try again in a moment",
        headers={"Retry-After": str(BUSY_RETRY_SECONDS)},
    )


def client_left() -> HTTPException:
    # Nobody is left to read this: it is for the logs. nginx uses the same number.
    return HTTPException(status_code=499, detail="The client closed the connection")


class UploadSlots:
    """How many bodies may be received at once. Only used from the event loop, so it needs no lock."""

    def __init__(self, limit: int) -> None:
        self._free = limit

    @property
    def full(self) -> bool:
        return self._free <= 0

    @contextmanager
    def use(self) -> Iterator[None]:
        self._free -= 1
        try:
            yield
        finally:
            self._free += 1


def inspect(file: BinaryIO, pipeline: InspectionPipeline, rail_crop: RailCropMode) -> tuple[dict, list[bytes]]:
    """All the heavy work for one upload: decode, run the models, encode what will be stored."""
    started = time.perf_counter()
    photo = read_photo(file)
    result = pipeline.analyze(photo, rail_crop=rail_crop)
    stored, stored_size = encode_jpeg(photo, PHOTO_SIDE, PHOTO_BYTES)
    thumbnail, _ = encode_jpeg(photo, THUMBNAIL_SIDE, THUMBNAIL_BYTES)
    timings = {
        "rail": result.rail_ms,
        "defects": result.defects_ms,
        "total": round((time.perf_counter() - started) * 1000, 1),
    }
    return {**result.to_document(), "image_size": list(stored_size), "timings_ms": timings}, [stored, thumbnail]


def read_fields(form: FormData, max_bytes: int) -> tuple[UploadFile, RailCropMode]:
    image, rail_crop = form.get("image"), form.get("railCrop", "auto")
    if not isinstance(image, UploadFile):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="image: Field required")
    if rail_crop not in get_args(RailCropMode):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"railCrop: Input should be one of {', '.join(get_args(RailCropMode))}",
        )
    if (image.size or 0) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail=f"Images must be under {max_bytes // 1024**2} MB"
        )
    return image, rail_crop


async def unless_client_leaves(request: Request, work: Awaitable[T]) -> T:
    """Cancel the work when the client closes the connection. A photo still waiting then leaves the queue."""
    job = asyncio.ensure_future(work)
    # The body has been read in full, so the only message left is the disconnection.
    left = asyncio.ensure_future(request.receive())
    try:
        await asyncio.wait({job, left}, return_when=asyncio.FIRST_COMPLETED)
        if not job.done():
            raise client_left()
        return job.result()
    finally:
        job.cancel()
        left.cancel()


# The form is not declared as parameters: FastAPI would receive all of it before checking who sends it.
@router.post(
    "",
    response_model=AnalysisOut,
    status_code=status.HTTP_201_CREATED,
    openapi_extra=FORM_SCHEMA,
    responses={
        408: {"model": ErrorOut, "description": "The upload was too slow"},
        413: {"model": ErrorOut, "description": "The file is too large"},
        415: {"model": ErrorOut, "description": "The file is not a JPEG, PNG or WebP image"},
        422: {"model": ErrorOut, "description": "The photo is too small, too narrow or too costly to decode"},
        429: {"model": ErrorOut, "description": "Demo quota used up; see Retry-After"},
        503: {"model": ErrorOut, "description": "Too many photos are waiting, or the models are missing"},
    },
)
async def create_analysis(request: Request, user: InspectorUser, db: Db, settings: AppSettings) -> AnalysisOut:
    """Run the rail and defect models on an uploaded photo. Nothing is saved as a defect yet."""
    state = request.app.state
    if state.pipeline is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The detection models are not loaded on this server"
        )
    # Everything that can refuse the photo comes before the first byte of it is read.
    if state.queue.full or state.uploads.full:
        raise busy()
    is_demo, address = user["role"] == "demo", client_ip(request)
    if is_demo:
        state.demo_limiter.hit(address)
        state.demo_total_limiter.hit("all visitors")

    try:
        with state.uploads.use():
            form = await request.form(max_files=1, max_fields=10, max_part_size=1024)
    except ClientDisconnect:
        raise client_left() from None

    try:
        image, rail_crop = read_fields(form, settings.max_upload_mb * 1024**2)
        # The upload stays in its temporary file until its turn, so waiting requests use little memory.
        work = state.queue.run(lambda: inspect(image.file, state.pipeline, rail_crop))
        (inspection, images), waited_ms = await unless_client_leaves(request, work)
    except QueueFull:  # it filled up during the upload
        if is_demo:
            state.demo_limiter.give_back(address)
            state.demo_total_limiter.give_back("all visitors")
        raise busy() from None
    except NotAnImage as error:
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail=str(error)) from None
    except BadPhotoSize as error:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)) from None
    finally:
        await form.close()

    timings = inspection["timings_ms"]
    timings["queue"] = waited_ms
    timings["total"] = round(timings["total"] + waited_ms, 1)
    request.state.log["inference_ms"] = timings

    def save() -> dict:
        expires_at = utcnow() + timedelta(minutes=settings.analysis_ttl_minutes)
        photo_id, thumbnail_id = save_images(db, images, expires_at)
        document = {
            "_id": uuid.uuid4().hex,
            "user_id": str(user["_id"]),
            **inspection,
            "photo_id": photo_id,
            "thumbnail_id": thumbnail_id,
            "created_at": utcnow(),
            "expires_at": expires_at,
        }
        db.analyses.insert_one(document)
        return document

    return analysis_out(await run_in_threadpool(save))
