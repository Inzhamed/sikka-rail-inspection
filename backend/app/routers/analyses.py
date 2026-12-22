import time
import uuid
from datetime import timedelta
from typing import Annotated, BinaryIO

from fastapi import APIRouter, Form, HTTPException, Request, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.db import utcnow
from app.deps import AppSettings, Db
from app.images import PHOTO_SIDE, THUMBNAIL_SIDE, encode_jpeg, save_images, shrink
from app.inference.photo import BadPhotoSize, NotAnImage, read_photo
from app.inference.pipeline import InspectionPipeline, RailCropMode
from app.inference.queue import QueueFull
from app.rate_limit import client_ip
from app.schemas import AnalysisOut, ErrorOut, analysis_out
from app.security import InspectorUser

router = APIRouter(prefix="/analyses", tags=["analyses"])

# About the time a small server needs for one or two photos.
QUEUE_RETRY_SECONDS = 10


def inspect(file: BinaryIO, pipeline: InspectionPipeline, rail_crop: RailCropMode) -> tuple[dict, list[bytes]]:
    """All the heavy work for one upload: decode, run the models, encode what will be stored."""
    started = time.perf_counter()
    photo = read_photo(file)
    result = pipeline.analyze(photo, rail_crop=rail_crop)
    stored = shrink(photo, PHOTO_SIDE)
    images = [encode_jpeg(stored), encode_jpeg(shrink(stored, THUMBNAIL_SIDE), quality=80)]
    timings = {
        "rail": result.rail_ms,
        "defects": result.defects_ms,
        "total": round((time.perf_counter() - started) * 1000, 1),
    }
    return {**result.to_document(), "image_size": list(stored.size), "timings_ms": timings}, images


@router.post(
    "",
    response_model=AnalysisOut,
    status_code=status.HTTP_201_CREATED,
    responses={
        413: {"model": ErrorOut, "description": "The file is too large"},
        415: {"model": ErrorOut, "description": "The file is not a JPEG, PNG or WebP image"},
        422: {"model": ErrorOut, "description": "The photo is too small, too narrow or has too many pixels"},
        429: {"model": ErrorOut, "description": "Demo quota used up; see Retry-After"},
        503: {"model": ErrorOut, "description": "Too many photos are waiting, or the models are missing"},
    },
)
async def create_analysis(
    request: Request,
    image: UploadFile,
    user: InspectorUser,
    db: Db,
    settings: AppSettings,
    rail_crop: Annotated[RailCropMode, Form(alias="railCrop")] = "auto",
) -> AnalysisOut:
    """Run the rail and defect models on an uploaded photo. Nothing is saved as a defect yet."""
    state = request.app.state
    if state.pipeline is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The detection models are not loaded on this server"
        )
    if (image.size or 0) > settings.max_upload_mb * 1024**2:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail=f"Images must be under {settings.max_upload_mb} MB"
        )
    queue_full = HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Many photos are being inspected right now, please try again in a moment",
        headers={"Retry-After": str(QUEUE_RETRY_SECONDS)},
    )
    # Checked before the quota, so being turned away does not cost the visitor one of their inspections.
    if state.queue.full:
        raise queue_full
    if user["role"] == "demo":
        state.demo_limiter.hit(client_ip(request))
        state.demo_total_limiter.hit("all visitors")

    try:
        # The upload stays in its temporary file until its turn, so waiting requests use no memory.
        (inspection, images), waited_ms = await state.queue.run(lambda: inspect(image.file, state.pipeline, rail_crop))
    except QueueFull:
        raise queue_full from None
    except NotAnImage as error:
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail=str(error)) from None
    except BadPhotoSize as error:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)) from None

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
