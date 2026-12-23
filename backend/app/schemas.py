"""The API contract. JSON uses camelCase; MongoDB documents use snake_case.

``openapi.json`` is generated from these models and the frontend types are generated from
``openapi.json``, so a change here is a change for every client.
"""

from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, StringConstraints
from pydantic.alias_generators import to_camel

from app.db import as_utc
from app.defect_classes import CLASS_INFO, ClassKind, Severity, choose_primary, verdict_for
from app.inference.quality import PhotoProblem

Role = Literal["admin", "technician", "demo"]
StaffRole = Literal["admin", "technician"]
# "false-alarm": a person looked and the finding is not real. It closes the record without counting as a repair.
RepairStatus = Literal["pending", "scheduled", "in-progress", "resolved", "false-alarm"]
# The damage a person can report when the model missed it.
MissedType = Literal["Squats", "SSquats"]
FoundBy = Literal["model", "person"]
Source = Literal["web", "desktop", "seed"]
# "joint" is not damage: a rail joint is a normal part of the track that needs regular checks.
Verdict = Literal["damage", "joint", "healthy", "nothing_found"]
# "no_rail": automatic mode saw no rail surface in the photo, so it did not look for damage.
RailDetection = Literal["cropped", "not_found", "skipped", "no_rail"]

# x1, y1, x2, y2 as fractions (0 to 1) of the stored photo, whatever its size or orientation.
Unit = Annotated[float, Field(ge=0, le=1)]
Box = tuple[Unit, Unit, Unit, Unit]

MAX_PASSWORD_BYTES = 72


def _fits_bcrypt(password: str) -> str:
    if len(password.encode()) > MAX_PASSWORD_BYTES:
        raise ValueError(f"The password is too long (at most {MAX_PASSWORD_BYTES} bytes)")
    return password


NewPassword = Annotated[str, Field(min_length=8), AfterValidator(_fits_bcrypt)]

# Stripped before the length checks, so a name made of spaces counts as empty.
Trimmed = Annotated[str, StringConstraints(strip_whitespace=True)]


def _to_utc(value: datetime) -> datetime:
    try:
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
    except OverflowError:
        raise ValueError("The date is out of range") from None


UtcDatetime = Annotated[datetime, AfterValidator(_to_utc)]


class ApiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        # JSON parsers accept NaN, and NaN passes ge/le checks.
        allow_inf_nan=False,
        # Responses always contain every field, so the generated types should say so.
        json_schema_serialization_defaults_required=True,
    )


class ErrorOut(ApiModel):
    detail: str


# --- users & auth -----------------------------------------------------------------


class UserOut(ApiModel):
    id: str
    name: str
    email: str
    role: Role
    created_at: datetime | None = None


class LoginRequest(ApiModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=1024)


class TokenOut(ApiModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(ApiModel):
    name: Trimmed = Field(min_length=1, max_length=80)
    email: EmailStr
    password: NewPassword
    role: StaffRole = "technician"


class UserUpdate(ApiModel):
    name: Trimmed | None = Field(None, min_length=1, max_length=80)
    email: EmailStr | None = None
    role: StaffRole | None = None
    password: NewPassword | None = None


class ProfileUpdate(ApiModel):
    name: Trimmed | None = Field(None, min_length=1, max_length=80)
    email: EmailStr | None = None


class PasswordChange(ApiModel):
    current_password: str = Field(max_length=1024)
    new_password: NewPassword


# --- detection ----------------------------------------------------------------------


class DetectionOut(ApiModel):
    label: str
    display_name: str
    kind: ClassKind
    confidence: float
    severity: Severity | None
    box: Box


class TimingsOut(ApiModel):
    """Milliseconds spent on the server."""

    queue: float
    rail: float
    defects: float
    total: float


class InspectionResult(ApiModel):
    """What the models found in one photo. Also the shape of the stored sample results."""

    verdict: Verdict
    primary: DetectionOut | None
    detections: list[DetectionOut]
    rail_detection: RailDetection
    rail_confidence: float | None
    rail_box: Box | None
    # True when the rail crop was turned 90 degrees clockwise before the defect model saw it.
    rotated: bool
    # Why the result may be wrong: the model invents or misses damage in photos like this.
    photo_problems: list[PhotoProblem]
    image_size: tuple[int, int]
    timings_ms: TimingsOut


class AnalysisOut(InspectionResult):
    id: str
    photo_id: str
    thumbnail_id: str
    expires_at: datetime


# --- defects & reports ----------------------------------------------------------------


class LocationIn(ApiModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    track_id: Trimmed = Field("", max_length=40)
    km_marker: float | None = Field(None, ge=0, le=10_000)


class Location(ApiModel):
    lat: float
    lng: float
    track_id: str
    km_marker: float | None


class DefectCreate(ApiModel):
    analysis_id: str = Field(max_length=64)
    location: LocationIn
    description: Trimmed = Field("", max_length=2000)
    source: Literal["web", "desktop"] = "web"
    # Which findings of the analysis to save, by their position in its ``detections``. Each becomes a defect.
    # With nothing here and nothing in ``missed``, the main finding is saved.
    detections: list[Annotated[int, Field(ge=0)]] = Field([], max_length=20)
    # Damage the person sees and the model did not mark. It has no box, so two of a type could not be told apart.
    missed: list[MissedType] = Field([], max_length=2)
    # From the photo's own data, or typed. The stored photo has no metadata, so only the person's client can tell.
    photo_taken_at: UtcDatetime | None = None


class DefectSeen(ApiModel):
    """The values on the person's screen when they made a change."""

    status: RepairStatus | None = None
    severity: Severity | None = None
    assigned_to: str | None = Field(None, max_length=80)
    scheduled_for: UtcDatetime | None = None
    location: LocationIn | None = None


class DefectUpdate(ApiModel):
    # When a value given here is no longer the current one, someone else changed it: the update is a 409.
    seen: DefectSeen | None = None
    status: RepairStatus | None = None
    severity: Severity | None = None
    assigned_to: Trimmed | None = Field(None, max_length=80)
    scheduled_for: UtcDatetime | None = None
    description: Trimmed | None = Field(None, max_length=2000)
    # Replaces the whole place, line and kilometre included.
    location: LocationIn | None = None


class NoteCreate(ApiModel):
    text: Trimmed = Field(min_length=1, max_length=1000)


class NoteOut(ApiModel):
    text: str
    author: str
    created_at: datetime


class HistoryEntry(ApiModel):
    event: Literal["status", "place", "severity", "team", "date"]
    # The status after this change.
    status: RepairStatus
    # Where the record was before its place was corrected.
    previous_location: Location | None
    # Severity, team and planned date: what it was and what it became. Null is no team, or no date.
    previous_value: str | None
    new_value: str | None
    changed_by: str
    changed_at: datetime


class DefectSummary(ApiModel):
    """One row of the list and one marker on the map."""

    id: str
    type: str
    display_name: str
    kind: ClassKind
    severity: Severity
    status: RepairStatus
    found_by: FoundBy
    # The model's score. Null when a person reported damage the model missed.
    confidence: float | None
    location: Location
    thumbnail_id: str
    # When it was saved here. The photo can be older, and is not always known to be.
    detected_at: datetime
    photo_taken_at: datetime | None
    resolved_at: datetime | None
    assigned_to: str | None
    created_by: str
    source: Source
    is_demo: bool
    can_edit: bool


class DefectPage(ApiModel):
    items: list[DefectSummary]
    total: int


class SamePhoto(ApiModel):
    """Another defect that was saved from the same photo."""

    id: str
    display_name: str
    severity: Severity
    status: RepairStatus


class DefectDetail(DefectSummary):
    photo_id: str
    image_size: tuple[int, int]
    rail_box: Box | None
    rail_detection: RailDetection
    rotated: bool
    photo_problems: list[PhotoProblem]
    detections: list[DetectionOut]
    # Which of the detections this defect is. Null when a person reported it: the model has no box for it.
    detection_index: int | None
    same_photo: list[SamePhoto]
    description: str
    scheduled_for: datetime | None
    notes: list[NoteOut]
    history: list[HistoryEntry]
    expires_at: datetime | None


class ReportCreate(ApiModel):
    defect_id: str = Field(max_length=64)
    title: Trimmed = Field(min_length=1, max_length=120)
    description: Trimmed = Field("", max_length=4000)
    action: Trimmed = Field("", max_length=2000)
    materials: Trimmed = Field("", max_length=2000)
    technician: Trimmed = Field(min_length=1, max_length=80)
    time_required: Trimmed = Field("", max_length=80)
    mark_resolved: bool = True


class ReportUpdate(ApiModel):
    # How many corrections the person's screen showed. When there are more by now, the update is a 409.
    seen_corrections: int = Field(ge=0)
    title: Trimmed | None = Field(None, min_length=1, max_length=120)
    description: Trimmed | None = Field(None, max_length=4000)
    action: Trimmed | None = Field(None, max_length=2000)
    materials: Trimmed | None = Field(None, max_length=2000)
    technician: Trimmed | None = Field(None, min_length=1, max_length=80)
    time_required: Trimmed | None = Field(None, max_length=80)


class ReportText(ApiModel):
    """What a correction replaced. Null is a part that was not corrected."""

    title: str | None = None
    description: str | None = None
    action: str | None = None
    materials: str | None = None
    technician: str | None = None
    time_required: str | None = None


class CorrectionOut(ApiModel):
    previous: ReportText
    changed_by: str
    changed_at: datetime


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
    corrections: list[CorrectionOut]
    can_edit: bool


# --- service information ---------------------------------------------------------------


class ClassOut(ApiModel):
    label: str
    display_name: str
    kind: ClassKind
    severity: Severity | None
    description: str


class MetaOut(ApiModel):
    version: str
    demo_enabled: bool
    demo_ttl_hours: int
    demo_analyses_per_hour: int
    max_upload_mb: int
    confidence_threshold: float
    classes: list[ClassOut]


class HealthOut(ApiModel):
    status: Literal["ok"] = "ok"
    version: str


class ReadyOut(ApiModel):
    ready: bool
    database: bool
    models: bool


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
    info = CLASS_INFO[item["label"]]
    return DetectionOut(
        label=item["label"],
        display_name=info["display"],
        kind=info["kind"],
        confidence=item["confidence"],
        severity=info["severity"],
        box=tuple(item["box"]),
    )


def inspection_result(doc: dict) -> InspectionResult:
    return InspectionResult(**_inspection_fields(doc))


def analysis_out(doc: dict) -> AnalysisOut:
    return AnalysisOut(
        **_inspection_fields(doc),
        id=doc["_id"],
        photo_id=doc["photo_id"],
        thumbnail_id=doc["thumbnail_id"],
        expires_at=as_utc(doc["expires_at"]),
    )


def _inspection_fields(doc: dict) -> dict:
    primary = choose_primary(doc["detections"])
    return {
        "verdict": verdict_for(doc["detections"]),
        "primary": detection_out(primary) if primary else None,
        "detections": [detection_out(d) for d in doc["detections"]],
        "rail_detection": doc["rail_detection"],
        "rail_confidence": doc["rail_confidence"],
        "rail_box": tuple(doc["rail_box"]) if doc["rail_box"] else None,
        "rotated": doc["rotated"],
        # Photos inspected before this was checked do not say.
        "photo_problems": doc.get("photo_problems", []),
        "image_size": tuple(doc["image_size"]),
        "timings_ms": doc["timings_ms"],
    }


def location_out(location: dict) -> Location:
    return Location(
        lat=location["lat"], lng=location["lng"], track_id=location["track_id"], km_marker=location["km_marker"]
    )


def history_out(entry: dict) -> HistoryEntry:
    previous = entry.get("previous_location")
    return HistoryEntry(
        event=entry.get("event", "status"),
        status=entry["status"],
        previous_location=location_out(previous) if previous else None,
        previous_value=entry.get("previous_value"),
        new_value=entry.get("new_value"),
        changed_by=entry["changed_by"],
        changed_at=as_utc(entry["changed_at"]),
    )


def _summary_fields(doc: dict, can_edit: bool) -> dict:
    info, location = CLASS_INFO[doc["type"]], doc["location"]
    return {
        "id": str(doc["_id"]),
        "type": doc["type"],
        "display_name": info["display"],
        "kind": info["kind"],
        "severity": doc["severity"],
        "status": doc["status"],
        # Records from before people could report missed damage do not say who found them.
        "found_by": doc.get("found_by", "model"),
        "confidence": doc["confidence"],
        "location": location_out(location),
        "thumbnail_id": doc["thumbnail_id"],
        "detected_at": as_utc(doc["detected_at"]),
        "photo_taken_at": as_utc(doc.get("photo_taken_at")),
        "resolved_at": as_utc(doc.get("resolved_at")),
        "assigned_to": doc.get("assigned_to"),
        "created_by": doc["created_by"]["name"],
        "source": doc["source"],
        "is_demo": doc["is_demo"],
        "can_edit": can_edit,
    }


def defect_summary(doc: dict, *, can_edit: bool) -> DefectSummary:
    return DefectSummary(**_summary_fields(doc, can_edit))


def _detection_index(doc: dict) -> int | None:
    if "detection_index" in doc:
        return doc["detection_index"]
    # Sample records, and defects from before a photo could give several: the one with the same type and score.
    found = [(d["label"], d["confidence"]) for d in doc["detections"]]
    this = (doc["type"], doc["confidence"])
    return found.index(this) if this in found else None


def defect_detail(doc: dict, *, can_edit: bool, same_photo: Iterable[dict] = ()) -> DefectDetail:
    return DefectDetail(
        **_summary_fields(doc, can_edit),
        photo_id=doc["photo_id"],
        image_size=tuple(doc["image_size"]),
        rail_box=tuple(doc["rail_box"]) if doc["rail_box"] else None,
        rail_detection=doc["rail_detection"],
        rotated=doc["rotated"],
        photo_problems=doc.get("photo_problems", []),
        detections=[detection_out(d) for d in doc["detections"]],
        detection_index=_detection_index(doc),
        same_photo=[
            SamePhoto(
                id=str(other["_id"]),
                display_name=CLASS_INFO[other["type"]]["display"],
                severity=other["severity"],
                status=other["status"],
            )
            for other in same_photo
        ],
        description=doc["description"],
        scheduled_for=as_utc(doc.get("scheduled_for")),
        notes=[NoteOut(text=n["text"], author=n["author"], created_at=as_utc(n["created_at"])) for n in doc["notes"]],
        history=[history_out(entry) for entry in doc["history"]],
        expires_at=as_utc(doc.get("expires_at")),
    )


def report_out(doc: dict, can_edit: bool) -> ReportOut:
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
        corrections=[
            CorrectionOut(
                previous=ReportText(**entry["previous"]),
                changed_by=entry["changed_by"],
                changed_at=as_utc(entry["changed_at"]),
            )
            for entry in doc.get("corrections", [])
        ],
        can_edit=can_edit,
    )
