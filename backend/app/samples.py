"""The sample records behind the public demo.

The photos and what the models found in them are real (``data/samples``, written by
``scripts/make_samples.py``). The places, dates and follow-up are simulated, and every
text says so. The same records are served by the API and shipped with the website as
``demo.json``, so ids and dates depend only on this file and on the day.
"""

import hashlib
import json
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path

from bson import ObjectId

from app.schemas import InspectionResult
from app.visibility import SAMPLE_SOURCE

SAMPLES_DIR = Path(__file__).parent / "data" / "samples"

AUTHOR = {"id": SAMPLE_SOURCE, "name": "Sample data"}
DESCRIPTION = "Sample record. The photo and the model's result are real; the place, dates and follow-up are simulated."

# Title, action and materials of the simulated repair for each class.
REPAIRS = {
    "Joint": ("joint check", "Tightened the fishplate bolts and checked the gap.", "Torque wrench"),
    "Squats": ("rail grinding", "Ground the running surface to remove the squat.", "Rail grinder"),
    "SSquats": ("rail replacement", "Replaced the damaged section of rail.", "Rail section, weld kit"),
}


@dataclass(frozen=True)
class SampleRecord:
    """Times are in days before midnight today, so a record always looks equally recent."""

    photo: str
    lat: float  # positions are points of data/dz_rail_points.json, so markers sit on a railway
    lng: float
    found: float
    # When it reached each later status, in order.
    steps: tuple[tuple[str, float], ...] = ()
    team: str | None = None
    planned_in: float | None = None  # days after midnight today
    note: str | None = None


RECORDS = (
    SampleRecord("squats-1", 36.73603, 3.11777, 0.4, note="Raised to critical."),
    SampleRecord("joint-1", 36.46598, 2.75557, 1.3),
    SampleRecord("ssquats-1", 35.62538, -0.5903, 2.35),
    SampleRecord("squats-2", 36.33126, 6.66067, 3.6, (("scheduled", 2.5),), "Sample team C", 2.4),
    SampleRecord("field-1", 36.83896, 7.75305, 4.45),
    SampleRecord("ssquats-2", 36.142, 5.48798, 5.3, (("scheduled", 4.4),), "Sample team C", 4.3),
    SampleRecord(
        "squats-1",
        35.60789,
        6.23583,
        6.55,
        (("scheduled", 5.6), ("in-progress", 0.6)),
        "Sample team C",
        note="Speed limit in place until the repair.",
    ),
    SampleRecord("joint-2", 36.19438, 1.3894, 8.4, (("scheduled", 6.3),), "Sample team A", 6.3),
    SampleRecord("squats-2", 34.85014, -1.37786, 10.6),
    SampleRecord(
        "ssquats-1",
        35.15755,
        -0.69323,
        13.3,
        (("scheduled", 11.5), ("in-progress", 1.4)),
        "Sample team B",
    ),
    SampleRecord(
        "joint-1",
        34.90361,
        5.74188,
        16.5,
        (("scheduled", 14.4), ("resolved", 9.5)),
        "Sample team C",
    ),
    SampleRecord("ssquats-2", 35.35922, 8.18686, 19.4, (("scheduled", 15.6),), "Sample team C", 1.35),
    SampleRecord(
        "squats-1",
        36.42807,
        3.86499,
        24.55,
        (("scheduled", 22.5), ("in-progress", 13.6), ("resolved", 12.4)),
        "Sample team A",
        note="Seen again on the next inspection, unchanged.",
    ),
    SampleRecord(
        "field-1",
        36.02054,
        4.744,
        31.4,
        (("scheduled", 29.5), ("in-progress", 3.6)),
        "Sample team A",
    ),
    SampleRecord(
        "ssquats-1",
        35.78216,
        0.60972,
        38.6,
        (("scheduled", 35.5), ("in-progress", 21.6), ("resolved", 20.4)),
        "Sample team B",
    ),
    SampleRecord(
        "squats-2",
        34.72525,
        3.2574,
        47.35,
        (("scheduled", 44.5), ("in-progress", 33.6), ("resolved", 33.3)),
        "Sample team A",
    ),
)


# Raised by a person, with the class's own severity still in the history. By photo, because the same damage
# cannot be critical in one record and less than that in another.
RAISED = {"squats-1": "critical"}


def load_manifest() -> dict[str, dict]:
    entries = json.loads((SAMPLES_DIR / "manifest.json").read_text(encoding="utf-8"))
    return {entry["id"]: entry for entry in entries}


def _record_id(kind: str, number: int) -> ObjectId:
    # Never reorder RECORDS: links to a sample record would open another one.
    return ObjectId(hashlib.sha256(f"sikka sample {kind} {number}".encode()).hexdigest()[:24])


def build_samples(
    today: datetime, manifest: dict[str, dict], image_ids: dict[str, tuple[str, str]]
) -> tuple[list[dict], list[dict]]:
    """Defect and report documents dated relative to ``today`` (midnight UTC).

    ``image_ids`` maps each sample photo to its photo and thumbnail id.
    """
    defects, reports = [], []
    for number, record in enumerate(RECORDS, start=1):

        def at(days_ago: float) -> datetime:
            return today - timedelta(days=days_ago)

        result = InspectionResult.model_validate(manifest[record.photo]["result"])
        photo_id, thumbnail_id = image_ids[record.photo]
        status = record.steps[-1][0] if record.steps else "pending"
        severity = RAISED.get(record.photo, result.primary.severity)
        history = [{"status": "pending", "changed_by": AUTHOR["name"], "changed_at": at(record.found)}]
        if severity != result.primary.severity:
            history.append(
                {
                    "event": "severity",
                    "status": "pending",
                    "previous_value": result.primary.severity,
                    "new_value": severity,
                    "changed_by": AUTHOR["name"],
                    "changed_at": at(record.found - 0.1),
                }
            )
        history += [{"status": s, "changed_by": record.team, "changed_at": at(days)} for s, days in record.steps]
        resolved_at = at(record.steps[-1][1]) if status == "resolved" else None
        defect = {
            "_id": _record_id("defect", number),
            "type": result.primary.label,
            "severity": severity,
            "status": status,
            "confidence": result.primary.confidence,
            "location": {
                "lat": record.lat,
                "lng": record.lng,
                # Left empty: the open map data has no line numbers or kilometre posts to show.
                "track_id": "",
                "km_marker": None,
            },
            "detections": [
                {"label": d.label, "confidence": d.confidence, "box": list(d.box)} for d in result.detections
            ],
            "rail_detection": result.rail_detection,
            "rail_box": list(result.rail_box) if result.rail_box else None,
            "rotated": result.rotated,
            "photo_problems": result.photo_problems,
            "image_size": list(result.image_size),
            "photo_id": photo_id,
            "thumbnail_id": thumbnail_id,
            "description": DESCRIPTION,
            "assigned_to": record.team,
            "scheduled_for": today + timedelta(days=record.planned_in) if record.planned_in else None,
            "detected_at": at(record.found),
            "resolved_at": resolved_at,
            "created_by": AUTHOR,
            "source": SAMPLE_SOURCE,
            "is_demo": False,
            "notes": [
                {"text": f"Sample note: {record.note}", "author": AUTHOR["name"], "created_at": at(record.found - 0.1)}
            ]
            if record.note
            else [],
            "history": history,
        }
        defects.append(defect)

        if resolved_at:
            title, action, materials = REPAIRS[result.primary.label]
            reports.append(
                {
                    "_id": _record_id("report", number),
                    "defect_id": str(defect["_id"]),
                    "title": f"Sample report: {title}",
                    "description": "Simulated follow-up of a sample record.",
                    "action": action,
                    "materials": materials,
                    "technician": record.team,
                    "time_required": "4 hours",
                    "created_by": AUTHOR,
                    "created_at": resolved_at,
                    "source": SAMPLE_SOURCE,
                    "is_demo": False,
                }
            )
    return defects, reports
