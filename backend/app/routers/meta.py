import logging
from typing import Annotated

import pymongo
from fastapi import APIRouter, HTTPException, Path, Request, Response, status
from pymongo.errors import PyMongoError

from app.db import as_utc, not_expired, utcnow
from app.defect_classes import CLASS_INFO
from app.deps import AppSettings, Db
from app.schemas import ClassOut, HealthOut, MetaOut, ReadyOut

router = APIRouter(tags=["meta"])
logger = logging.getLogger("sikka")

VERSION = "2.0.0"
IMAGE_CACHE_SECONDS = 24 * 60 * 60


@router.get("/health", response_model=HealthOut)
async def health() -> HealthOut:
    """Is the process alive? Async and free of any lookup, so it answers while photos are being inspected."""
    return HealthOut(version=VERSION)


@router.get("/ready", response_model=ReadyOut, responses={503: {"model": ReadyOut, "description": "Not ready yet"}})
def ready(request: Request, response: Response) -> ReadyOut:
    """Can the service do its job? Checks the database and the models."""
    state = request.app.state
    database = state.db_ready
    if database:
        try:
            with pymongo.timeout(2):
                state.db.command("ping")
        except PyMongoError:
            database = False
    models = state.pipeline is not None
    if not (database and models):
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadyOut(ready=database and models, database=database, models=models)


@router.get("/meta", response_model=MetaOut)
async def meta(settings: AppSettings) -> MetaOut:
    """Public information clients need before login: classes, limits and demo access."""
    return MetaOut(
        version=VERSION,
        demo_enabled=settings.demo_enabled,
        demo_ttl_hours=settings.demo_ttl_hours,
        demo_analyses_per_hour=settings.demo_analyses_per_hour,
        max_upload_mb=settings.max_upload_mb,
        confidence_threshold=settings.defect_confidence,
        classes=[
            ClassOut(
                label=label,
                display_name=info["display"],
                kind=info["kind"],
                severity=info["severity"],
                description=info["description"],
            )
            for label, info in CLASS_INFO.items()
        ],
    )


@router.get(
    "/images/{image_id}",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}, "description": "The image"}},
)
def get_image(image_id: Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")], db: Db) -> Response:
    document = db.images.find_one({"_id": image_id, **not_expired()})
    if document is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")
    max_age = IMAGE_CACHE_SECONDS
    if expires_at := as_utc(document.get("expires_at")):
        max_age = min(max_age, max(0, int((expires_at - utcnow()).total_seconds())))
    return Response(
        content=bytes(document["data"]),
        media_type=document["content_type"],
        headers={
            # Private: a shared cache must not keep a photo after it has been deleted here.
            "Cache-Control": f"private, max-age={max_age}, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
