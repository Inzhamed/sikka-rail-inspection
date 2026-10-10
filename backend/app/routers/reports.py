from fastapi import APIRouter, Query, status

from app.db import utcnow
from app.deps import Db
from app.routers.defects import ensure_can_edit, find_defect
from app.schemas import ReportCreate, ReportOut, report_out
from app.security import CurrentUser, InspectorUser

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("", response_model=list[ReportOut])
def list_reports(_: CurrentUser, db: Db, defect_id: str | None = Query(None, alias="defectId")) -> list[ReportOut]:
    query = {"defect_id": defect_id} if defect_id else {}
    return [report_out(doc) for doc in db.reports.find(query).sort("created_at", -1)]


@router.post("", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def create_report(body: ReportCreate, user: InspectorUser, db: Db) -> ReportOut:
    """File an intervention report for a defect, optionally marking the defect as resolved."""
    defect = find_defect(db, body.defect_id)
    ensure_can_edit(user, defect)

    now = utcnow()
    document = {
        "defect_id": str(defect["_id"]),
        "title": body.title.strip(),
        "description": body.description.strip(),
        "action": body.action.strip(),
        "materials": body.materials.strip(),
        "technician": body.technician.strip(),
        "time_required": body.time_required.strip(),
        "created_by": {"id": str(user["_id"]), "name": user["name"]},
        "created_at": now,
    }
    if defect.get("expires_at"):
        document["expires_at"] = defect["expires_at"]
    document["_id"] = db.reports.insert_one(document).inserted_id

    if body.mark_resolved and defect["status"] != "resolved":
        db.defects.update_one(
            {"_id": defect["_id"]},
            {
                "$set": {"status": "resolved"},
                "$push": {"history": {"status": "resolved", "changed_by": user["name"], "changed_at": now}},
            },
        )
    return report_out(document)
