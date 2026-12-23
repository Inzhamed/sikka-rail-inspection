from datetime import UTC, date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.db import as_utc, not_expired, object_id, utcnow
from app.defect_classes import CLASS_INFO, Severity, choose_primary, verdict_for
from app.deps import AppSettings, Db
from app.images import delete_images, set_image_expiry
from app.schemas import (
    DefectCreate,
    DefectDetail,
    DefectPage,
    DefectSeen,
    DefectUpdate,
    ErrorOut,
    LocationIn,
    NoteCreate,
    RepairStatus,
    defect_detail,
    defect_summary,
)
from app.security import CurrentUser, DeletingUser, InspectorUser
from app.visibility import can_edit, visible_to

router = APIRouter(prefix="/defects", tags=["defects"])

TRANSITIONS: dict[str, set[str]] = {
    "pending": {"scheduled", "in-progress", "resolved", "false-alarm"},
    "scheduled": {"pending", "in-progress", "resolved", "false-alarm"},
    "in-progress": {"scheduled", "resolved", "false-alarm"},
    "resolved": {"pending"},
    "false-alarm": {"pending"},
}

# Demo limits keep a script from filling the free database; the others keep documents small.
MAX_NOTES = 200
MAX_DEMO_NOTES = 10
MAX_HISTORY = 200
MAX_DEMO_HISTORY = 50

# A camera whose clock was never set starts in 1970, 1980 or 2000.
OLDEST_PHOTO = datetime(2001, 1, 1, tzinfo=UTC)

CONFLICT = {409: {"model": ErrorOut, "description": "Not possible in the defect's current state"}}


def find_defect(db: Db, defect_id: str, user: dict) -> dict:
    """A defect the user cannot see is reported exactly like one that does not exist."""
    defect = db.defects.find_one({"_id": object_id(defect_id), **visible_to(user)})
    if defect is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Defect not found")
    return defect


def find_editable_defect(db: Db, defect_id: str, user: dict) -> dict:
    defect = find_defect(db, defect_id, user)
    if not can_edit(user, defect):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Sample records cannot be changed")
    return defect


def status_change(defect: dict, new_status: str, user: dict) -> tuple[dict, dict]:
    """The ``$set`` and ``$push`` parts of the update that moves a defect to a new status."""
    if new_status not in TRANSITIONS[defect["status"]]:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A defect cannot go from {defect['status']} to {new_status}",
        )
    refuse_full_history(defect, user)
    now = utcnow()
    return (
        {"status": new_status, "resolved_at": now if new_status == "resolved" else None},
        {"history": {"status": new_status, "changed_by": user["name"], "changed_at": now}},
    )


def refuse_full_history(defect: dict, user: dict, new_entries: int = 1) -> None:
    limit = MAX_DEMO_HISTORY if user["role"] == "demo" else MAX_HISTORY
    if len(defect["history"]) + new_entries > limit:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This defect has too many changes")


def refuse_past_date(defect: dict, planned: datetime | None) -> None:
    """A repair cannot be planned for a day that is over. A date that passed while it waited can stay."""
    if planned is None or day_of(planned) == day_of(defect.get("scheduled_for")):
        return
    # Yesterday here can still be today for someone further west.
    if day_of(planned) < utcnow().date() - timedelta(days=1):
        raise HTTPException(status_code=422, detail="scheduledFor: A repair cannot be planned for a day in the past")


def refuse_impossible_photo_date(taken: datetime | None) -> None:
    """The clock of the camera was wrong, or a year was mistyped."""
    # A day of tolerance: cameras seldom say their time zone, and clocks differ.
    if taken and not OLDEST_PHOTO <= taken <= utcnow() + timedelta(days=1):
        raise HTTPException(status_code=422, detail="photoTakenAt: This can't be when the photo was taken")


def day_of(moment: datetime | None) -> date | None:
    """The planned date is a day, whatever the time stored with it."""
    return as_utc(moment).date() if moment else None


def field_changes(defect: dict, changes: dict) -> list[dict]:
    """What the history says about a new severity, team or planned date."""

    def text(value: object) -> str | None:
        return as_utc(value).isoformat() if isinstance(value, datetime) else value or None

    entries = []
    for event, field in (("severity", "severity"), ("team", "assigned_to"), ("date", "scheduled_for")):
        old, new = defect.get(field), changes.get(field, defect.get(field))
        if (day_of(old) == day_of(new)) if event == "date" else (old or None) == (new or None):
            continue
        entries.append({"event": event, "previous_value": text(old), "new_value": text(new)})
    return entries


def refuse_unseen_changes(defect: dict, changes: dict, seen: DefectSeen) -> None:
    """Stop a change made on an old screen from undoing what someone else did in the meantime."""

    def comparable(value: object) -> object:
        if isinstance(value, LocationIn):
            return value.model_dump()
        return day_of(value) if isinstance(value, datetime) else value or None

    for field in seen.model_fields_set & changes.keys():
        current = comparable(defect.get(field))
        # Asking for what is already there is harmless: a repeated request, or two people who agree.
        if current not in (comparable(getattr(seen, field)), comparable(changes[field])):
            raise just_changed()


def just_changed() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT, detail="This defect has just been changed, please reload it"
    )


def detail_out(user: dict, defect: dict) -> DefectDetail:
    return defect_detail(defect, can_edit=can_edit(user, defect))


@router.get("", response_model=DefectPage)
def list_defects(
    user: CurrentUser,
    db: Db,
    status_filter: Annotated[RepairStatus | None, Query(alias="status")] = None,
    severity: Severity | None = None,
    defect_type: Annotated[str | None, Query(alias="type", max_length=40)] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> DefectPage:
    filters = {"status": status_filter, "severity": severity, "type": defect_type}
    query = {**visible_to(user), **{key: value for key, value in filters.items() if value}}
    # _id breaks ties, so pages never repeat or skip a record.
    page = db.defects.find(query).sort([("detected_at", -1), ("_id", -1)]).skip(offset).limit(limit)
    return DefectPage(
        items=[defect_summary(doc, can_edit=can_edit(user, doc)) for doc in page],
        total=db.defects.count_documents(query),
    )


@router.get("/{defect_id}", response_model=DefectDetail)
def get_defect(defect_id: str, user: CurrentUser, db: Db) -> DefectDetail:
    return detail_out(user, find_defect(db, defect_id, user))


@router.post(
    "",
    response_model=DefectDetail,
    status_code=status.HTTP_201_CREATED,
    responses={200: {"model": DefectDetail, "description": "This analysis was already saved"}, **CONFLICT},
)
def create_defect(
    body: DefectCreate, user: InspectorUser, db: Db, settings: AppSettings, response: Response
) -> DefectDetail:
    """Save the result of an analysis as a defect at a given location. Safe to repeat."""
    refuse_impossible_photo_date(body.photo_taken_at)
    # The analysis is looked up first. Saving writes the defect before it removes the analysis, so an
    # analysis that has just disappeared always has its defect by the time of the second lookup.
    analysis = db.analyses.find_one({"_id": body.analysis_id, "user_id": str(user["_id"]), **not_expired()})
    already_saved = {"analysis_id": body.analysis_id, "created_by.id": str(user["_id"]), **not_expired()}
    if existing := db.defects.find_one(already_saved):
        response.status_code = status.HTTP_200_OK
        return detail_out(user, existing)
    if analysis is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="This analysis has expired, please inspect the photo again"
        )
    primary = choose_primary(analysis["detections"])
    if body.missed_type:
        if verdict_for(analysis["detections"]) == "damage":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="The model did find damage in this photo, please save that"
            )
        primary = {"label": body.missed_type, "confidence": None}
    if primary is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Nothing was found in this photo, so there is nothing to save",
        )

    now = utcnow()
    is_demo = user["role"] == "demo"
    expires_at = now + timedelta(hours=settings.demo_ttl_hours) if is_demo else None
    document = {
        "analysis_id": analysis["_id"],
        "type": primary["label"],
        "severity": CLASS_INFO[primary["label"]]["severity"],
        "status": "pending",
        "found_by": "person" if body.missed_type else "model",
        "confidence": primary["confidence"],
        "location": body.location.model_dump(),
        **{
            key: analysis[key]
            for key in ("detections", "rail_detection", "rail_box", "rotated", "image_size", "photo_id", "thumbnail_id")
        },
        "photo_problems": analysis.get("photo_problems", []),
        "description": body.description,
        "assigned_to": None,
        "scheduled_for": None,
        "detected_at": now,
        "photo_taken_at": body.photo_taken_at,
        "resolved_at": None,
        "created_by": {"id": str(user["_id"]), "name": user["name"]},
        "source": body.source,
        "is_demo": is_demo,
        "notes": [],
        "history": [{"status": "pending", "changed_by": user["name"], "changed_at": now}],
    }
    if expires_at is not None:
        document["expires_at"] = expires_at

    # In this order, stopping at any point loses nothing: the photos outlive the analysis before the
    # defect needs them, and the analysis is still there to retry with until the defect exists.
    set_image_expiry(db, [analysis["photo_id"], analysis["thumbnail_id"]], expires_at)
    try:
        document["_id"] = db.defects.insert_one(document).inserted_id
    except DuplicateKeyError:  # the same request arrived twice at the same moment
        response.status_code = status.HTTP_200_OK
        return detail_out(user, db.defects.find_one(already_saved))
    db.analyses.delete_one({"_id": analysis["_id"]})
    return detail_out(user, document)


@router.patch("/{defect_id}", response_model=DefectDetail, responses=CONFLICT)
def update_defect(defect_id: str, body: DefectUpdate, user: InspectorUser, db: Db) -> DefectDetail:
    defect = find_editable_defect(db, defect_id, user)

    changes = body.model_dump(exclude_unset=True, exclude={"seen", "location"})
    if body.location:
        # All of it: a line that was left out is no longer the line.
        changes["location"] = body.location.model_dump()
    for required in ("status", "severity", "description"):
        if changes.get(required, "") is None:
            changes.pop(required)
    if "assigned_to" in changes:
        changes["assigned_to"] = changes["assigned_to"] or None

    if body.seen:
        refuse_unseen_changes(defect, changes, body.seen)
    refuse_past_date(defect, changes.get("scheduled_for"))

    # Written only if these are still the values that were checked.
    checked = ("severity", "assigned_to", "scheduled_for", "location")
    unchanged = {field: defect.get(field) for field in checked if field in changes}
    update: dict = {"$set": changes}
    entries = []
    if changes.get("status", defect["status"]) != defect["status"]:
        status_fields, push = status_change(defect, changes["status"], user)
        changes.update(status_fields)
        entries.append(push["history"])
    others = field_changes(defect, changes)
    if changes.get("location", defect["location"]) != defect["location"]:
        others.append({"event": "place", "previous_location": defect["location"]})
    after = {"status": changes.get("status", defect["status"]), "changed_by": user["name"], "changed_at": utcnow()}
    entries += [entry | after for entry in others]
    if entries:
        refuse_full_history(defect, user, len(entries))
        update["$push"] = {"history": {"$each": entries}}
    if not changes:
        return detail_out(user, defect)
    return detail_out(user, apply_update(db, defect, update, **unchanged))


def apply_update(db: Db, defect: dict, update: dict, **conditions: object) -> dict:
    # Matching on the status that was read means two people cannot both move the same defect.
    updated = db.defects.find_one_and_update(
        {"_id": defect["_id"], "status": defect["status"], **conditions}, update, return_document=ReturnDocument.AFTER
    )
    if updated is None:
        raise just_changed()
    return updated


@router.post("/{defect_id}/notes", response_model=DefectDetail, status_code=status.HTTP_201_CREATED, responses=CONFLICT)
def add_note(defect_id: str, body: NoteCreate, user: InspectorUser, db: Db) -> DefectDetail:
    defect = find_editable_defect(db, defect_id, user)
    limit = MAX_DEMO_NOTES if user["role"] == "demo" else MAX_NOTES
    updated = db.defects.find_one_and_update(
        # "No note at position limit - 1" is checked and written in one step, so parallel requests cannot pass it.
        {"_id": defect["_id"], f"notes.{limit - 1}": {"$exists": False}},
        {"$push": {"notes": {"text": body.text, "author": user["name"], "created_at": utcnow()}}},
        return_document=ReturnDocument.AFTER,
    )
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=f"A defect can have at most {limit} notes here"
        )
    return detail_out(user, updated)


@router.delete("/{defect_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_defect(defect_id: str, user: DeletingUser, db: Db) -> Response:
    defect = find_editable_defect(db, defect_id, user)
    # The defect goes before its photos and after its reports: if this stops halfway, it can be repeated.
    db.reports.delete_many({"defect_id": str(defect["_id"])})
    db.defects.delete_one({"_id": defect["_id"]})
    delete_images(db, [defect["photo_id"], defect["thumbnail_id"]])
    return Response(status_code=status.HTTP_204_NO_CONTENT)
