from datetime import UTC, datetime

from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database

from app.config import Settings


def connect(settings: Settings) -> Database:
    client: MongoClient = MongoClient(settings.mongo_uri, tz_aware=True, serverSelectionTimeoutMS=10_000)
    return client[settings.mongo_db]


def ensure_indexes(db: Database) -> None:
    db.users.create_index([("email", ASCENDING)], unique=True)
    db.defects.create_index([("detected_at", DESCENDING)])
    db.reports.create_index([("defect_id", ASCENDING)])
    # Documents carrying an ``expires_at`` date are removed by MongoDB once it passes
    # (unsaved analyses, their images, and defects/reports created from the public demo).
    for collection in (db.images, db.analyses, db.defects, db.reports):
        collection.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)


def utcnow() -> datetime:
    return datetime.now(UTC)


def as_utc(value: datetime | None) -> datetime | None:
    """MongoDB stores UTC; make sure values are timezone-aware before returning them."""
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)
