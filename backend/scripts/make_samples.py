"""Inspect the sample photos with the deployed models and write everything the demo needs.

    python scripts/make_samples.py

Reads the photos in ``frontend/public/samples`` and writes, next to them, ``manifest.json``
(results the site can show while the server sleeps), ``thumbs/*.webp`` and ``demo.json`` (the
sample records). The photos and the manifest are also copied to ``app/data/samples``, so
the API can write the same records to its database without running a model.
"""

import json
import math
import secrets
import shutil
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

from PIL import Image

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
from app.config import Settings  # noqa: E402
from app.defect_classes import CLASS_INFO  # noqa: E402
from app.images import THUMBNAIL_SIDE, shrink  # noqa: E402
from app.inference.photo import read_photo  # noqa: E402
from app.inference.pipeline import InspectionPipeline  # noqa: E402
from app.samples import SAMPLES_DIR, build_samples, track_id  # noqa: E402
from app.schemas import defect_detail, inspection_result, report_out  # noqa: E402

PUBLIC_DIR = BACKEND_DIR.parent / "frontend" / "public" / "samples"
# Dates in demo.json are relative to this day. It is fixed so that the file only changes when the data does.
ANCHOR = datetime(2026, 12, 22, tzinfo=UTC)

# The class each photo is labelled with in the test set, by the first part of its name.
LABELS = {"squats": "Squats", "ssquats": "SSquats", "joint": "Joint", "healthy": "Healthy"}

# In display order: photo, a point on a real railway (from app/data/dz_rail_points.json) and a simulated distance.
PHOTOS = [
    ("squats-1", 36.13309, 5.36505, 306.2),
    ("ssquats-1", 36.29137, 2.26784, 118.9),
    ("joint-1", 36.70259, 4.10679, 107.4),
    ("squats-2", 34.78, 0.14449, 174.6),
    ("ssquats-2", 36.23783, 7.93774, 102.3),
    ("joint-2", 35.75191, 4.54932, 63.8),
    ("healthy-1", 33.17968, 6.06445, 208.5),
    ("field-1", 31.67465, -2.18804, 611.7),
]

CITIES = {
    "Algiers": (36.754, 3.059),
    "Annaba": (36.900, 7.767),
    "Batna": (35.556, 6.174),
    "Béchar": (31.617, -2.217),
    "Biskra": (34.850, 5.728),
    "Blida": (36.470, 2.828),
    "Bordj Bou Arréridj": (36.073, 4.761),
    "Bouira": (36.375, 3.902),
    "Chlef": (36.165, 1.335),
    "Constantine": (36.365, 6.615),
    "Djelfa": (34.670, 3.263),
    "Khemis Miliana": (36.261, 2.220),
    "M'Sila": (35.706, 4.542),
    "Oran": (35.697, -0.631),
    "Relizane": (35.737, 0.556),
    "Saïda": (34.830, 0.152),
    "Sétif": (36.191, 5.414),
    "Sidi Bel Abbès": (35.190, -0.631),
    "Skikda": (36.876, 6.909),
    "Souk Ahras": (36.286, 7.951),
    "Tébessa": (35.404, 8.124),
    "Tizi Ouzou": (36.712, 4.046),
    "Tlemcen": (34.878, -1.315),
    "Touggourt": (33.100, 6.067),
}


def nearest_city(lat: float, lng: float) -> str:
    def distance(city: str) -> float:
        city_lat, city_lng = CITIES[city]
        return math.hypot(lat - city_lat, (lng - city_lng) * math.cos(math.radians(lat)))

    return min(CITIES, key=distance)


def inspect(pipeline: InspectionPipeline, path: Path) -> dict:
    """The stored result of one photo, as the API would answer it."""
    started = time.perf_counter()
    with path.open("rb") as file:
        photo = read_photo(file)
    result = pipeline.analyze(photo)
    total = round((time.perf_counter() - started) * 1000, 1)

    sample_id = path.stem
    if label := LABELS.get(sample_id.split("-")[0]):
        found = {d.label for d in result.detections}
        if found != {label}:
            raise SystemExit(f"{sample_id} is labelled {label}, but the model found {found or 'nothing'}")
    document = {
        **result.to_document(),
        "image_size": photo.size,
        "timings_ms": {"queue": 0, "rail": result.rail_ms, "defects": result.defects_ms, "total": total},
    }
    return inspection_result(document).model_dump(mode="json", by_alias=True)


def write_json(path: Path, content: object) -> None:
    path.write_text(json.dumps(content, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def main() -> None:
    # No .env: the published results must come from the default thresholds.
    pipeline = InspectionPipeline.from_settings(Settings(_env_file=None, jwt_secret=secrets.token_hex(32)))
    if pipeline is None:
        raise SystemExit("The model files are missing from backend/models")
    # The first run is slower than the following ones, and its time would be published.
    inspect(pipeline, PUBLIC_DIR / "field-1.jpg")

    thumbs = PUBLIC_DIR / "thumbs"
    thumbs.mkdir(exist_ok=True)
    SAMPLES_DIR.mkdir(parents=True, exist_ok=True)

    manifest = []
    for sample_id, lat, lng, km in PHOTOS:
        photo_path = PUBLIC_DIR / f"{sample_id}.jpg"
        result = inspect(pipeline, photo_path)
        with Image.open(photo_path) as photo:
            shrink(photo, THUMBNAIL_SIDE).save(thumbs / f"{sample_id}.webp", quality=80, method=6)
        shutil.copyfile(photo_path, SAMPLES_DIR / photo_path.name)
        label = LABELS.get(sample_id.split("-")[0])
        manifest.append(
            {
                "id": sample_id,
                "photo": photo_path.name,
                "thumbnail": f"thumbs/{sample_id}.webp",
                "title": CLASS_INFO[label]["display"] if label else "Colour field photo",
                "origin": "test-image" if label else "field-photo",
                "location": {"lat": lat, "lng": lng, "trackId": track_id(lng), "kmMarker": km},
                "place": f"near {nearest_city(lat, lng)}",
                "result": result,
            }
        )
    write_json(PUBLIC_DIR / "manifest.json", manifest)
    write_json(SAMPLES_DIR / "manifest.json", manifest)

    by_id = {entry["id"]: entry for entry in manifest}
    static_ids = {key: (f"static:{entry['photo']}", f"static:{entry['thumbnail']}") for key, entry in by_id.items()}
    defects, reports = build_samples(ANCHOR, by_id, static_ids)
    demo = {
        "anchor": f"{ANCHOR:%Y-%m-%dT%H:%M:%SZ}",
        "defects": [defect_detail(d, can_edit=False).model_dump(mode="json", by_alias=True) for d in defects],
        "reports": [report_out(r).model_dump(mode="json", by_alias=True) for r in reports],
    }
    write_json(PUBLIC_DIR / "demo.json", demo)
    print(f"Wrote {len(manifest)} sample photos, {len(defects)} records and {len(reports)} reports")


if __name__ == "__main__":
    main()
