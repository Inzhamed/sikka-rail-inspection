from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.db import utcnow
from app.deps import Db
from app.routers.defects import CONFLICT, apply_update, find_editable_defect, status_change
from app.schemas import ReportCreate, ReportOut, report_out
from app.security import CurrentUser, InspectorUser
from app.visibility import visible_to

router = APIRouter(prefix="/reports", tags=["reports"])

MAX_LISTED = 500
MAX_REPORTS_PER_DEFECT = 50
MAX_DEMO_REPORTS_PER_DEFECT = 3


@router.get("", response_model=list[ReportOut])
def list_reports(
    user: CurrentUser, db: Db, defect_id: Annotated[str | None, Query(alias="defectId", max_length=64)] = None
) -> list[ReportOut]:
    """Newest first, at most 500."""
    query = visible_to(user)
    if defect_id:
        query["defect_id"] = defect_id
    return [report_out(doc) for doc in db.reports.find(query).sort("created_at", -1).limit(MAX_LISTED)]


@router.post("", response_model=ReportOut, status_code=status.HTTP_201_CREATED, responses=CONFLICT)
def create_report(body: ReportCreate, user: InspectorUser, db: Db) -> ReportOut:
    """File an intervention report for a defect, optionally marking the defect as resolved."""
    defect = find_editable_defect(db, body.defect_id, user)
    limit = MAX_DEMO_REPORTS_PER_DEFECT if user["role"] == "demo" else MAX_REPORTS_PER_DEFECT
    if defect.get("report_count", 0) >= limit:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=f"A defect can have at most {limit} reports here"
        )

    document = {
        **body.model_dump(exclude={"defect_id", "mark_resolved"}),
        "defect_id": str(defect["_id"]),
        "created_by": {"id": str(user["_id"]), "name": user["name"]},
        "created_at": utcnow(),
        # Copied from the defect, so that visible_to() works on both collections.
        "source": defect["source"],
        "is_demo": defect["is_demo"],
    }
    if defect.get("expires_at"):
        document["expires_at"] = defect["expires_at"]

    # The defect first: if someone else has just moved it, no report is left behind. The count is
    # checked and raised in the same step as the status, so parallel requests cannot pass the limit.
    update: dict = {"$inc": {"report_count": 1}}
    if body.mark_resolved and defect["status"] != "resolved":
        update["$set"], update["$push"] = status_change(defect, "resolved", user)
    apply_update(db, defect, update, report_count={"$not": {"$gte": limit}})
    document["_id"] = db.reports.insert_one(document).inserted_id
    return report_out(document)
