from datetime import UTC, datetime

from bson import ObjectId
from bson.errors import InvalidId
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database

from app.config import Settings


def connect(settings: Settings) -> Database:
    client: MongoClient = MongoClient(settings.mongo_uri, tz_aware=True, serverSelectionTimeoutMS=5_000)
    return client[settings.mongo_db]


def ensure_indexes(db: Database) -> None:
    db.users.create_index([("email", ASCENDING)], unique=True)
    db.defects.create_index([("detected_at", DESCENDING)])
    # A finding of an analysis can only ever become one defect, even when "Save" is sent twice.
    if "analysis_id_1" in db.defects.index_information():  # from when a photo could give one defect only
        db.defects.drop_index("analysis_id_1")
    db.defects.create_index(
        [("analysis_id", ASCENDING), ("detection_index", ASCENDING), ("type", ASCENDING)],
        unique=True,
        partialFilterExpression={"analysis_id": {"$exists": True}},
    )
    db.reports.create_index([("defect_id", ASCENDING)])
    # Documents carrying an ``expires_at`` date are removed by MongoDB once it passes
    # (unsaved analyses, their images, and defects/reports created from the public demo).
    for collection in (db.images, db.analyses, db.defects, db.reports):
        collection.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)


def object_id(value: str) -> ObjectId | None:
    try:
        return ObjectId(value)
    except InvalidId:
        return None


def not_expired() -> dict:
    """MongoDB only removes expired documents about once a minute, so queries must skip them too."""
    return {"expires_at": {"$not": {"$lte": utcnow()}}}


def utcnow() -> datetime:
    """Now, in the milliseconds MongoDB keeps: a value reads back exactly as it was written."""
    now = datetime.now(UTC)
    return now.replace(microsecond=now.microsecond // 1000 * 1000)


def as_utc(value: datetime | None) -> datetime | None:
    """MongoDB stores UTC; make sure values are timezone-aware before returning them."""
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)
