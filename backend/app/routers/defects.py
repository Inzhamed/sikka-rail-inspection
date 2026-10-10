from datetime import timedelta

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, HTTPException, Query, Response, status

from app.db import as_utc, utcnow
from app.defect_classes import Severity, choose_primary, severity_for
from app.deps import AppSettings, Db
from app.images import set_image_expiry
from app.schemas import DefectCreate, DefectOut, DefectUpdate, NoteCreate, RepairStatus, defect_out
from app.security import AdminUser, CurrentUser, InspectorUser

router = APIRouter(prefix="/defects", tags=["defects"])


def find_defect(db: Db, defect_id: str) -> dict:
    try:
        defect = db.defects.find_one({"_id": ObjectId(defect_id)})
    except InvalidId:
        defect = None
    if defect is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Defect not found")
    return defect


def ensure_can_edit(user: dict, defect: dict) -> None:
    """Demo visitors may only change records they created themselves during the demo."""
    if user["role"] == "demo" and defect.get("created_by", {}).get("id") != str(user["_id"]):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="In the demo you can only change defects you saved yourself",
        )


@router.get("", response_model=list[DefectOut])
def list_defects(
    _: CurrentUser,
    db: Db,
    status_filter: RepairStatus | None = Query(None, alias="status"),
    severity: Severity | None = None,
    defect_type: str | None = Query(None, alias="type"),
    limit: int = Query(500, ge=1, le=2000),
) -> list[DefectOut]:
    query: dict = {}
    if status_filter:
        query["status"] = status_filter
    if severity:
        query["severity"] = severity
    if defect_type:
        query["type"] = defect_type
    return [defect_out(doc) for doc in db.defects.find(query).sort("detected_at", -1).limit(limit)]


@router.get("/{defect_id}", response_model=DefectOut)
def get_defect(defect_id: str, _: CurrentUser, db: Db) -> DefectOut:
    return defect_out(find_defect(db, defect_id))


@router.post("", response_model=DefectOut, status_code=status.HTTP_201_CREATED)
def create_defect(body: DefectCreate, user: InspectorUser, db: Db, settings: AppSettings) -> DefectOut:
    """Save the result of an analysis as a defect at a given location."""
    analysis = db.analyses.find_one({"_id": body.analysis_id, "user_id": str(user["_id"])})
    if analysis is None or as_utc(analysis["expires_at"]) < utcnow():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="This analysis has expired, please run the detection again"
        )
    primary = choose_primary(analysis["detections"])
    if primary is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No defect was detected in this image, so there is nothing to save",
        )

    is_demo = user["role"] == "demo"
    expires_at = utcnow() + timedelta(hours=settings.demo_ttl_hours) if is_demo else None
    now = utcnow()
    location = body.location
    document = {
        "type": primary["label"],
        "severity": severity_for(primary["label"]),
        "status": "pending",
        "confidence": primary["confidence"],
        "location": {
            "lat": location.lat,
            "lng": location.lng,
            "track_id": location.track_id.strip(),
            "km_marker": location.km_marker,
        },
        "detections": analysis["detections"],
        "image_id": analysis["annotated_image_id"],
        "original_image_id": analysis["original_image_id"],
        "roi_image_id": analysis["roi_image_id"],
        "description": body.description.strip(),
        "assigned_to": None,
        "scheduled_for": None,
        "detected_at": now,
        "created_by": {"id": str(user["_id"]), "name": user["name"]},
        "source": body.source,
        "is_demo": is_demo,
        "notes": [],
        "history": [{"status": "pending", "changed_by": user["name"], "changed_at": now}],
    }
    if expires_at is not None:
        document["expires_at"] = expires_at

    document["_id"] = db.defects.insert_one(document).inserted_id
    set_image_expiry(db, [document["image_id"], document["original_image_id"], document["roi_image_id"]], expires_at)
    db.analyses.delete_one({"_id": analysis["_id"]})
    return defect_out(document)


@router.patch("/{defect_id}", response_model=DefectOut)
def update_defect(defect_id: str, body: DefectUpdate, user: InspectorUser, db: Db) -> DefectOut:
    defect = find_defect(db, defect_id)
    ensure_can_edit(user, defect)

    changes = body.model_dump(exclude_unset=True)
    for required in ("status", "severity"):
        if changes.get(required, "") is None:
            changes.pop(required)
    if isinstance(changes.get("assigned_to"), str):
        changes["assigned_to"] = changes["assigned_to"].strip() or None

    update: dict = {}
    if changes:
        update["$set"] = changes
    if "status" in changes and changes["status"] != defect["status"]:
        update["$push"] = {"history": {"status": changes["status"], "changed_by": user["name"], "changed_at": utcnow()}}
    if update:
        db.defects.update_one({"_id": defect["_id"]}, update)
    return defect_out(db.defects.find_one({"_id": defect["_id"]}))


@router.post("/{defect_id}/notes", response_model=DefectOut, status_code=status.HTTP_201_CREATED)
def add_note(defect_id: str, body: NoteCreate, user: InspectorUser, db: Db) -> DefectOut:
    defect = find_defect(db, defect_id)
    ensure_can_edit(user, defect)
    note = {"text": body.text.strip(), "author": user["name"], "created_at": utcnow()}
    db.defects.update_one({"_id": defect["_id"]}, {"$push": {"notes": note}})
    return defect_out(db.defects.find_one({"_id": defect["_id"]}))


@router.delete("/{defect_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_defect(defect_id: str, _: AdminUser, db: Db) -> Response:
    defect = find_defect(db, defect_id)
    db.images.delete_many({"_id": {"$in": [defect["image_id"], defect["original_image_id"], defect["roi_image_id"]]}})
    db.reports.delete_many({"defect_id": str(defect["_id"])})
    db.defects.delete_one({"_id": defect["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
