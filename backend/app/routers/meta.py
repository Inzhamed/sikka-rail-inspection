from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Request, Response, status

from app.defect_classes import CLASS_INFO
from app.deps import AppSettings, Db

router = APIRouter(tags=["meta"])

VERSION = "2.0.0"


@router.get("/health")
def health(request: Request) -> dict:
    return {"status": "ok", "version": VERSION, "modelsLoaded": request.app.state.pipeline is not None}


@router.get("/meta")
def meta(settings: AppSettings) -> dict:
    """Public information the dashboard needs before login: classes and demo access."""
    return {
        "version": VERSION,
        "demoEnabled": settings.demo_enabled,
        "demoTtlHours": settings.demo_ttl_hours,
        "classes": [
            {
                "label": label,
                "displayName": info["display"],
                "severity": info["severity"],
                "color": info["color"],
                "description": info["description"],
            }
            for label, info in CLASS_INFO.items()
        ],
    }


@router.get("/images/{image_id}")
def get_image(image_id: Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")], db: Db) -> Response:
    document = db.images.find_one({"_id": image_id})
    if document is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")
    return Response(
        content=bytes(document["data"]),
        media_type=document["content_type"],
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )
