"""Request/response models. JSON uses camelCase; MongoDB documents use snake_case."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field
from pydantic.alias_generators import to_camel

from app.db import as_utc
from app.defect_classes import CLASS_INFO, Severity

Role = Literal["admin", "technician", "demo"]
StaffRole = Literal["admin", "technician"]
RepairStatus = Literal["pending", "scheduled", "in-progress", "resolved"]
Verdict = Literal["defect", "healthy", "nothing_found"]
RailDetection = Literal["cropped", "not_found", "skipped"]


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


# --- users & auth -----------------------------------------------------------------


class UserOut(ApiModel):
    id: str
    name: str
    email: str
    role: Role
    created_at: datetime | None = None


class LoginRequest(ApiModel):
    email: str
    password: str


class TokenOut(ApiModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(ApiModel):
    name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: StaffRole = "technician"


class UserUpdate(ApiModel):
    name: str | None = Field(None, min_length=1, max_length=80)
    email: EmailStr | None = None
    role: StaffRole | None = None
    password: str | None = Field(None, min_length=8, max_length=128)


class ProfileUpdate(ApiModel):
    name: str | None = Field(None, min_length=1, max_length=80)
    email: EmailStr | None = None


class PasswordChange(ApiModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


# --- detection ----------------------------------------------------------------------


class DetectionOut(ApiModel):
    label: str
    display_name: str
    confidence: float
    severity: Severity | None
    box: tuple[int, int, int, int]


class AnalysisOut(ApiModel):
    id: str
    verdict: Verdict
    primary: DetectionOut | None
    detections: list[DetectionOut]
    rail_detection: RailDetection
    rail_confidence: float | None
    rotated: bool
    image_size: tuple[int, int]
    original_image_id: str
    roi_image_id: str
    annotated_image_id: str
    timings_ms: dict[str, float]
    expires_at: datetime


# --- defects & reports ----------------------------------------------------------------


class Location(ApiModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    track_id: str = Field("", max_length=40)
    km_marker: float | None = Field(None, ge=0, le=10_000)


class DefectCreate(ApiModel):
    analysis_id: str
    location: Location
    description: str = Field("", max_length=2000)
    source: Literal["web", "desktop"] = "web"


class DefectUpdate(ApiModel):
    status: RepairStatus | None = None
    severity: Severity | None = None
    assigned_to: str | None = Field(None, max_length=80)
    scheduled_for: datetime | None = None
    description: str | None = Field(None, max_length=2000)


class NoteCreate(ApiModel):
    text: str = Field(min_length=1, max_length=1000)


class NoteOut(ApiModel):
    text: str
    author: str
    created_at: datetime


class HistoryEntry(ApiModel):
    status: RepairStatus
    changed_by: str
    changed_at: datetime


class DefectOut(ApiModel):
    id: str
    type: str
    display_name: str
    severity: Severity
    status: RepairStatus
    confidence: float
    location: Location
    detections: list[DetectionOut]
    image_id: str
    original_image_id: str
    roi_image_id: str
    description: str
    assigned_to: str | None
    scheduled_for: datetime | None
    detected_at: datetime
    created_by: str
    created_by_id: str
    source: str
    is_demo: bool
    notes: list[NoteOut]
    history: list[HistoryEntry]
    expires_at: datetime | None


class ReportCreate(ApiModel):
    defect_id: str
    title: str = Field(min_length=1, max_length=120)
    description: str = Field("", max_length=4000)
    action: str = Field("", max_length=2000)
    materials: str = Field("", max_length=2000)
    technician: str = Field(min_length=1, max_length=80)
    time_required: str = Field("", max_length=80)
    mark_resolved: bool = True


class ReportOut(ApiModel):
    id: str
    defect_id: str
    title: str
    description: str
    action: str
    materials: str
    technician: str
    time_required: str
    created_by: str
    created_at: datetime


# --- document -> response converters ------------------------------------------------


def user_out(doc: dict) -> UserOut:
    return UserOut(
        id=str(doc["_id"]),
        name=doc.get("name") or doc.get("username") or doc["email"],
        email=doc["email"],
        role=doc["role"],
        created_at=as_utc(doc.get("created_at")),
    )


def detection_out(item: dict) -> DetectionOut:
    info = CLASS_INFO.get(item["label"], {})
    return DetectionOut(
        label=item["label"],
        display_name=info.get("display", item["label"]),
        confidence=item["confidence"],
        severity=info.get("severity"),
        box=tuple(item["box"]),
    )


def defect_out(doc: dict) -> DefectOut:
    location = doc["location"]
    return DefectOut(
        id=str(doc["_id"]),
        type=doc["type"],
        display_name=CLASS_INFO.get(doc["type"], {}).get("display", doc["type"]),
        severity=doc["severity"],
        status=doc["status"],
        confidence=doc.get("confidence", 0.0),
        location=Location(
            lat=location["lat"],
            lng=location["lng"],
            track_id=location.get("track_id", ""),
            km_marker=location.get("km_marker"),
        ),
        detections=[detection_out(d) for d in doc.get("detections", [])],
        image_id=doc["image_id"],
        original_image_id=doc["original_image_id"],
        roi_image_id=doc["roi_image_id"],
        description=doc.get("description", ""),
        assigned_to=doc.get("assigned_to"),
        scheduled_for=as_utc(doc.get("scheduled_for")),
        detected_at=as_utc(doc["detected_at"]),
        created_by=doc.get("created_by", {}).get("name", "unknown"),
        created_by_id=doc.get("created_by", {}).get("id", ""),
        source=doc.get("source", "web"),
        is_demo=doc.get("is_demo", False),
        notes=[
            NoteOut(text=n["text"], author=n["author"], created_at=as_utc(n["created_at"]))
            for n in doc.get("notes", [])
        ],
        history=[
            HistoryEntry(status=h["status"], changed_by=h["changed_by"], changed_at=as_utc(h["changed_at"]))
            for h in doc.get("history", [])
        ],
        expires_at=as_utc(doc.get("expires_at")),
    )


def report_out(doc: dict) -> ReportOut:
    return ReportOut(
        id=str(doc["_id"]),
        defect_id=doc["defect_id"],
        title=doc["title"],
        description=doc.get("description", ""),
        action=doc.get("action", ""),
        materials=doc.get("materials", ""),
        technician=doc["technician"],
        time_required=doc.get("time_required", ""),
        created_by=doc.get("created_by", {}).get("name", "unknown"),
        created_at=as_utc(doc["created_at"]),
    )
