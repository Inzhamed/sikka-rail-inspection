"""Fill the database with sample inspection data for the demo.

Every image is analysed by the real models; only the locations, dates and
maintenance follow-up are simulated. Seeded records carry ``source="seed"`` so the
dashboard can label them as sample data, and ``--reset`` only ever removes those.

Example:
    python -m app.seed --images ../../PFC2/data/test/images --count 45 --reset
"""

import argparse
import json
import random
from datetime import timedelta
from pathlib import Path

from PIL import Image

from app.config import get_settings
from app.db import connect, ensure_indexes, utcnow
from app.defect_classes import choose_primary, severity_for
from app.images import save_image
from app.inference.pipeline import InspectionPipeline

POINTS_FILE = Path(__file__).parent / "data" / "dz_rail_points.json"
TEAMS = ["Team Alger-Centre", "Team Blida", "Team Oran", "Team Constantine", "Team Sétif"]
INSPECTION_RUNS = ["Inspection run IR-02", "Inspection run IR-05", "Inspection run IR-07"]
NOTES = [
    "Confirmed on site, ultrasonic check requested.",
    "Speed restriction to 60 km/h until repair.",
    "Close to a level crossing, prioritise.",
    "Photographed again on the return trip, unchanged.",
]
REPAIRS = {
    "Joint": (
        "Joint inspection and re-tightening",
        "Re-tightened fishplate bolts and checked the gap.",
        "Torque wrench",
    ),
    "Squats": ("Rail grinding", "Ground the running surface to remove the squat.", "Rail grinder"),
    "SSquats": ("Rail head repair", "Replaced the damaged rail section.", "Rail section, thermite weld kit"),
}


def track_id(lng: float) -> str:
    # Neutral regional codes from longitude bands; real line references are not in the OSM export.
    return f"DZ-{int(lng + 2.5):02d}"


def follow_up(rng: random.Random, detected_at, now) -> list[tuple[str, object]]:
    """A plausible status history: older defects are further along."""
    age_days = (now - detected_at).days
    steps = [("pending", detected_at)]
    for status, min_age, chance in (("scheduled", 3, 0.75), ("in-progress", 10, 0.6), ("resolved", 18, 0.7)):
        if age_days < min_age or rng.random() > chance:
            break
        steps.append((status, steps[-1][1] + timedelta(days=rng.uniform(1, max(1.5, age_days / 4)))))
    return [(s, t) for s, t in steps if t < now]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--count", type=int, default=45)
    parser.add_argument("--reset", action="store_true", help="Remove previously seeded records first")
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()

    settings = get_settings()
    db = connect(settings)
    ensure_indexes(db)
    pipeline = InspectionPipeline.from_settings(settings)
    if pipeline is None:
        raise SystemExit(f"Models not found in {settings.models_dir}")

    if args.reset:
        seeded = list(db.defects.find({"source": "seed"}, {"image_id": 1, "original_image_id": 1, "roi_image_id": 1}))
        image_ids = [d[k] for d in seeded for k in ("image_id", "original_image_id", "roi_image_id")]
        db.images.delete_many({"_id": {"$in": image_ids}})
        db.reports.delete_many({"defect_id": {"$in": [str(d["_id"]) for d in seeded]}})
        db.defects.delete_many({"source": "seed"})
        print(f"Removed {len(seeded)} seeded defects")

    rng = random.Random(args.seed)
    points = json.loads(POINTS_FILE.read_text(encoding="utf-8"))["points"]
    paths = sorted(p for p in args.images.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    rng.shuffle(paths)

    analysed = []
    for path in paths:
        result = pipeline.analyze(Image.open(path))
        detections = [{"label": d.label, "confidence": d.confidence, "box": list(d.box)} for d in result.detections]
        primary = choose_primary(detections)
        if primary:
            analysed.append((result, detections, primary))
        if len(analysed) >= args.count:
            break
    if not analysed:
        raise SystemExit("No defects were detected in the given images")

    now = utcnow()
    for index in range(args.count):
        result, detections, primary = analysed[index % len(analysed)]
        lat, lng = rng.choice(points)
        detected_at = now - timedelta(days=rng.uniform(0.2, 75), minutes=rng.randint(0, 600))
        history = follow_up(rng, detected_at, now)
        status = history[-1][0]
        team = rng.choice(TEAMS) if status != "pending" else None

        severity = severity_for(primary["label"])
        notes = []
        if primary["label"] == "Squats" and rng.random() < 0.25:
            severity = "critical"
            notes.append({"text": "Escalated after field check: deep squat.", "author": team or "Supervisor"})
        if rng.random() < 0.3:
            notes.append({"text": rng.choice(NOTES), "author": team or "Supervisor"})

        document = {
            "type": primary["label"],
            "severity": severity,
            "status": status,
            "confidence": primary["confidence"],
            "location": {"lat": lat, "lng": lng, "track_id": track_id(lng), "km_marker": round(rng.uniform(1, 450), 1)},
            "detections": detections,
            "image_id": save_image(db, result.annotated, None),
            "original_image_id": save_image(db, result.original, None),
            "roi_image_id": save_image(db, result.roi, None),
            "description": "",
            "assigned_to": team,
            "scheduled_for": history[1][1] + timedelta(days=2) if len(history) > 1 else None,
            "detected_at": detected_at,
            "created_by": {"id": "seed", "name": rng.choice(INSPECTION_RUNS)},
            "source": "seed",
            "is_demo": False,
            "notes": [{**n, "created_at": detected_at + timedelta(hours=rng.uniform(2, 30))} for n in notes],
            "history": [{"status": s, "changed_by": team or "Inspection system", "changed_at": t} for s, t in history],
        }
        defect_id = db.defects.insert_one(document).inserted_id

        if status == "resolved":
            title, action, materials = REPAIRS.get(primary["label"], ("Repair", "Repaired the rail.", ""))
            db.reports.insert_one(
                {
                    "defect_id": str(defect_id),
                    "title": title,
                    "description": f"{primary['label']} on {document['location']['track_id']}.",
                    "action": action,
                    "materials": materials,
                    "technician": team,
                    "time_required": f"{rng.randint(2, 8)} hours",
                    "created_by": {"id": "seed", "name": team},
                    "created_at": history[-1][1],
                }
            )
    print(f"Seeded {args.count} defects from {len(analysed)} analysed images")


if __name__ == "__main__":
    main()
