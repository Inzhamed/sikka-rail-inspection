"""Images are stored in MongoDB so they work the same locally and in any deployment."""

import io
import uuid
from datetime import datetime

from bson import Binary
from PIL import Image
from pymongo.database import Database

from app.db import utcnow
from app.visibility import SAMPLE_SOURCE

PHOTO_SIDE = 1280
THUMBNAIL_SIDE = 320


def shrink(image: Image.Image, max_side: int) -> Image.Image:
    if max(image.size) <= max_side:
        return image
    small = image.copy()
    small.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    return small


def encode_jpeg(image: Image.Image, quality: int = 85) -> bytes:
    # Pillow writes only the pixels, so EXIF (and with it the phone's GPS position) is dropped.
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=quality, optimize=True)
    return buffer.getvalue()


def image_document(image_id: str, data: bytes, expires_at: datetime | None = None) -> dict:
    document = {"_id": image_id, "data": Binary(data), "content_type": "image/jpeg", "created_at": utcnow()}
    if expires_at is not None:
        document["expires_at"] = expires_at
    return document


def save_images(db: Database, images: list[bytes], expires_at: datetime) -> list[str]:
    # Random ids: images are served without authentication, so they must not be guessable.
    documents = [image_document(uuid.uuid4().hex, data, expires_at) for data in images]
    db.images.insert_many(documents)
    return [document["_id"] for document in documents]


def set_image_expiry(db: Database, image_ids: list[str], expires_at: datetime | None) -> None:
    update = {"$set": {"expires_at": expires_at}} if expires_at else {"$unset": {"expires_at": ""}}
    db.images.update_many({"_id": {"$in": image_ids}}, update)


def delete_images(db: Database, image_ids: list[str]) -> None:
    """Sample photos are shared between records, so they are kept."""
    db.images.delete_many({"_id": {"$in": image_ids}, "source": {"$ne": SAMPLE_SOURCE}})
