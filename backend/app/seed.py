"""Keep the sample records of the public demo in the database, dated relative to today.

The API does this by itself when SEED_SAMPLE_DATA is true. By hand:
    python -m app.seed             # write the sample records now
    python -m app.seed --remove    # remove them

Only documents with ``source: "seed"`` are ever replaced or removed.
"""

import argparse
import hashlib
import io
from contextlib import suppress
from datetime import datetime, timedelta

from PIL import Image
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError, PyMongoError

from app.config import get_settings
from app.db import connect, ensure_indexes, utcnow
from app.images import THUMBNAIL_BYTES, THUMBNAIL_SIDE, encode_jpeg, image_document
from app.samples import RECORDS, SAMPLES_DIR, build_samples, load_manifest
from app.visibility import SAMPLE_SOURCE

MARKER = "sample_data"
# How long one server may take before another assumes that it crashed and starts over.
LEASE = timedelta(minutes=5)


def refresh_samples(db: Database, now: datetime | None = None, force: bool = False) -> bool:
    """Write today's version of the sample records, unless that is already done. Returns True if written.

    With several servers, or a restart in the middle, exactly one does the work at a time.
    """
    now = now or utcnow()
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    content = hashlib.sha256((SAMPLES_DIR / "manifest.json").read_bytes() + repr(RECORDS).encode()).hexdigest()[:12]
    version = f"{today:%Y-%m-%d} {content}"

    if not force and not _claim(db, version, now):
        return False
    try:
        _write(db, today)
    except Exception:
        # Give the place back, so the next attempt does not have to wait for the lease to end.
        with suppress(PyMongoError):
            db.markers.update_one({"_id": MARKER}, {"$set": {"locked_until": now}})
        raise
    db.markers.update_one({"_id": MARKER}, {"$set": {"version": version, "locked_until": now}}, upsert=True)
    return True


def _claim(db: Database, version: str, now: datetime) -> bool:
    with suppress(DuplicateKeyError):  # another server created the marker at the same moment
        db.markers.update_one({"_id": MARKER}, {"$setOnInsert": {"version": None, "locked_until": now}}, upsert=True)
    claimed = db.markers.find_one_and_update(
        {"_id": MARKER, "version": {"$ne": version}, "locked_until": {"$lte": now}},
        {"$set": {"locked_until": now + LEASE}},
    )
    return claimed is not None


def _write(db: Database, today: datetime) -> None:
    manifest = load_manifest()
    images, image_ids = [], {}
    for sample_id, entry in manifest.items():
        data = (SAMPLES_DIR / entry["photo"]).read_bytes()
        with Image.open(io.BytesIO(data)) as photo:
            thumbnail, _ = encode_jpeg(photo, THUMBNAIL_SIDE, THUMBNAIL_BYTES)
        # Ids follow the content, so a replaced photo is never confused with a cached older one.
        photo_id = hashlib.sha256(data).hexdigest()[:32]
        thumbnail_id = hashlib.sha256(b"thumbnail" + data).hexdigest()[:32]
        images += [image_document(photo_id, data), image_document(thumbnail_id, thumbnail)]
        image_ids[sample_id] = (photo_id, thumbnail_id)

    defects, reports = build_samples(today, manifest, image_ids)
    # Photos first, so no record ever points to a missing one.
    for collection, documents in (
        (db.images, [{**image, "source": SAMPLE_SOURCE} for image in images]),
        (db.defects, defects),
        (db.reports, reports),
    ):
        for document in documents:
            collection.replace_one({"_id": document["_id"], "source": SAMPLE_SOURCE}, document, upsert=True)
    for collection, documents in ((db.reports, reports), (db.defects, defects), (db.images, images)):
        collection.delete_many({"source": SAMPLE_SOURCE, "_id": {"$nin": [doc["_id"] for doc in documents]}})


def remove_samples(db: Database) -> int:
    removed = db.defects.delete_many({"source": SAMPLE_SOURCE}).deleted_count
    db.reports.delete_many({"source": SAMPLE_SOURCE})
    db.images.delete_many({"source": SAMPLE_SOURCE})
    db.markers.delete_one({"_id": MARKER})
    return removed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--remove", action="store_true", help="remove the sample records instead")
    args = parser.parse_args()

    settings = get_settings()
    db = connect(settings)
    if args.remove:
        print(f"Removed {remove_samples(db)} sample records from the database '{settings.mongo_db}'")
        return
    ensure_indexes(db)
    refresh_samples(db, force=True)
    print(f"Wrote {len(RECORDS)} sample records to the database '{settings.mongo_db}'")


if __name__ == "__main__":
    main()
