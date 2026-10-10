import io
import uuid
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Form, HTTPException, Request, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError

from app.db import as_utc, utcnow
from app.defect_classes import choose_primary
from app.deps import AppSettings, Db
from app.images import save_image
from app.inference.pipeline import RailCropMode
from app.rate_limit import client_ip
from app.schemas import AnalysisOut, detection_out
from app.security import InspectorUser

router = APIRouter(prefix="/analyses", tags=["analyses"])

Image.MAX_IMAGE_PIXELS = 50_000_000
MAX_ANALYSIS_SIDE = 2400


def load_upload(data: bytes) -> Image.Image:
    try:
        picture = Image.open(io.BytesIO(data))
        picture.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="The file is not a supported image"
        ) from None
    picture = ImageOps.exif_transpose(picture).convert("RGB")
    if max(picture.size) > MAX_ANALYSIS_SIDE:
        picture.thumbnail((MAX_ANALYSIS_SIDE, MAX_ANALYSIS_SIDE), Image.Resampling.LANCZOS)
    return picture


def analysis_out(doc: dict) -> AnalysisOut:
    primary = choose_primary(doc["detections"])
    if primary is not None:
        verdict = "defect"
    elif any(d["label"] == "Healthy" for d in doc["detections"]):
        verdict = "healthy"
    else:
        verdict = "nothing_found"
    return AnalysisOut(
        id=doc["_id"],
        verdict=verdict,
        primary=detection_out(primary) if primary else None,
        detections=[detection_out(d) for d in doc["detections"]],
        rail_detection=doc["rail_detection"],
        rail_confidence=doc["rail_confidence"],
        rotated=doc["rotated"],
        image_size=tuple(doc["image_size"]),
        original_image_id=doc["original_image_id"],
        roi_image_id=doc["roi_image_id"],
        annotated_image_id=doc["annotated_image_id"],
        timings_ms=doc["timings_ms"],
        expires_at=as_utc(doc["expires_at"]),
    )


@router.post("", response_model=AnalysisOut, status_code=status.HTTP_201_CREATED)
def create_analysis(
    request: Request,
    image: UploadFile,
    user: InspectorUser,
    db: Db,
    settings: AppSettings,
    rail_crop: Annotated[RailCropMode, Form(alias="railCrop")] = "auto",
) -> AnalysisOut:
    """Run the rail + defect models on an uploaded photo. Nothing is saved as a defect yet."""
    pipeline = request.app.state.pipeline
    if pipeline is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The detection models are not loaded on this server"
        )
    if user["role"] == "demo":
        request.app.state.demo_limiter.hit(client_ip(request))

    limit = settings.max_upload_mb * 1024 * 1024
    data = image.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Images must be under {settings.max_upload_mb} MB",
        )

    result = pipeline.analyze(load_upload(data), rail_crop=rail_crop)

    expires_at = utcnow() + timedelta(minutes=settings.analysis_ttl_minutes)
    document = {
        "_id": uuid.uuid4().hex,
        "user_id": str(user["_id"]),
        "detections": [{"label": d.label, "confidence": d.confidence, "box": list(d.box)} for d in result.detections],
        "rail_detection": result.rail_detection,
        "rail_confidence": result.rail_confidence,
        "rotated": result.rotated,
        "image_size": list(result.original.size),
        "original_image_id": save_image(db, result.original, expires_at),
        "roi_image_id": save_image(db, result.roi, expires_at),
        "annotated_image_id": save_image(db, result.annotated, expires_at),
        "timings_ms": result.timings_ms,
        "created_at": utcnow(),
        "expires_at": expires_at,
    }
    db.analyses.insert_one(document)
    return analysis_out(document)
