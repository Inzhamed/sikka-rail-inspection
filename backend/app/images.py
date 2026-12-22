"""Images are stored in MongoDB so they work the same locally and in any deployment."""

import io
import uuid
from datetime import datetime

from bson import Binary
from PIL import Image
from pymongo.database import Database

from app.db import utcnow

PHOTO_SIDE = 1280
THUMBNAIL_SIDE = 320
# With the daily budget of demo inspections, these bound what visitors can add to a 512 MB database.
PHOTO_BYTES = 300_000
THUMBNAIL_BYTES = 30_000
QUALITIES = (85, 75, 65, 50, 35)


def shrink(image: Image.Image, max_side: int) -> Image.Image:
    if max(image.size) <= max_side:
        return image
    small = image.copy()
    small.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    return small


def encode_jpeg(image: Image.Image, max_side: int, max_bytes: int) -> tuple[bytes, tuple[int, int]]:
    """The best JPEG that fits both limits, and its size in pixels.

    Nearly every photo fits by quality alone. Only pictures close to pure noise are made smaller.
    """
    while True:
        # A new picture, holding pixels only: Pillow would copy a comment found in ``info``.
        small = shrink(image, max_side)
        pixels = Image.new("RGB", small.size)
        pixels.paste(small)
        for quality in QUALITIES:
            buffer = io.BytesIO()
            pixels.save(buffer, format="JPEG", quality=quality, optimize=True)
            if buffer.tell() <= max_bytes:
                return buffer.getvalue(), pixels.size
        max_side = max(pixels.size) * 3 // 4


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
    db.images.delete_many({"_id": {"$in": image_ids}})
