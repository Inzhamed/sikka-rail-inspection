"""Images are stored in MongoDB so they work the same locally and in any deployment."""

import io
import uuid
from datetime import datetime

from bson import Binary
from PIL import Image
from pymongo.database import Database

from app.db import utcnow

MAX_STORED_SIDE = 1600


def encode_jpeg(image: Image.Image, quality: int = 88) -> tuple[bytes, int, int]:
    image = image.convert("RGB")
    if max(image.size) > MAX_STORED_SIDE:
        image = image.copy()
        image.thumbnail((MAX_STORED_SIDE, MAX_STORED_SIDE), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=quality, optimize=True)
    return buffer.getvalue(), image.width, image.height


def save_image(db: Database, image: Image.Image, expires_at: datetime | None) -> str:
    # Random ids: images are served without authentication, so they must not be guessable.
    image_id = uuid.uuid4().hex
    data, width, height = encode_jpeg(image)
    document = {
        "_id": image_id,
        "data": Binary(data),
        "content_type": "image/jpeg",
        "width": width,
        "height": height,
        "created_at": utcnow(),
    }
    if expires_at is not None:
        document["expires_at"] = expires_at
    db.images.insert_one(document)
    return image_id


def set_image_expiry(db: Database, image_ids: list[str], expires_at: datetime | None) -> None:
    update = {"$set": {"expires_at": expires_at}} if expires_at else {"$unset": {"expires_at": ""}}
    db.images.update_many({"_id": {"$in": image_ids}}, update)
