"""Sample evenly spaced points along Algeria's main railway lines from an OpenStreetMap export.

The points are used by ``app.seed`` so demo defects sit on real tracks.
Input: a GeoJSON export of ``railway=rail`` ways (e.g. from overpass-turbo).

Example:
    python scripts/extract_rail_points.py rails.geojson app/data/dz_rail_points.json --spacing-km 4
"""

import argparse
import json
import math
from pathlib import Path


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lon1, lat1, lon2, lat2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("geojson", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--spacing-km", type=float, default=4.0)
    args = parser.parse_args()

    features = json.loads(args.geojson.read_text(encoding="utf-8"))["features"]
    points: list[list[float]] = []
    for feature in features:
        if feature["properties"].get("usage") != "main" or feature["geometry"]["type"] != "LineString":
            continue
        coords = feature["geometry"]["coordinates"]
        travelled = args.spacing_km  # take the first vertex of every way
        for previous, current in zip(coords, coords[1:], strict=False):
            if travelled >= args.spacing_km:
                points.append([round(previous[1], 5), round(previous[0], 5)])
                travelled = 0.0
            travelled += haversine_km(tuple(previous), tuple(current))

    # Drop near-duplicates where separate ways meet.
    unique: list[list[float]] = []
    for point in points:
        if all(abs(point[0] - p[0]) + abs(point[1] - p[1]) > 0.01 for p in unique[-50:]):
            unique.append(point)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps(
            {
                "attribution": "Railway geometry (c) OpenStreetMap contributors, ODbL 1.0",
                "points": unique,
            }
        ),
        encoding="utf-8",
    )
    print(f"{len(unique)} points written to {args.out}")


if __name__ == "__main__":
    main()
