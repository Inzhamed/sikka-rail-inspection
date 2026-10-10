"""Turn an OpenStreetMap railway export into a small GeoJSON overlay for the dashboard map.

Keeps main and branch lines and simplifies them with Douglas-Peucker.
Example:
    python scripts/simplify_rail_network.py rails.geojson ../frontend/public/rail-network.geojson --tolerance 0.0015
"""

import argparse
import json
import math
from pathlib import Path


def perpendicular(point, start, end) -> float:
    if start == end:
        return math.dist(point, start)
    (x, y), (x1, y1), (x2, y2) = point, start, end
    return abs((y2 - y1) * x - (x2 - x1) * y + x2 * y1 - y2 * x1) / math.dist(start, end)


def simplify(points: list, tolerance: float) -> list:
    """Iterative Douglas-Peucker (avoids recursion limits on long lines)."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        index, distance = first, 0.0
        for i in range(first + 1, last):
            d = perpendicular(points[i], points[first], points[last])
            if d > distance:
                index, distance = i, d
        if distance > tolerance:
            keep[index] = True
            stack += [(first, index), (index, last)]
    return [p for p, k in zip(points, keep, strict=True) if k]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("geojson", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--tolerance", type=float, default=0.0015, help="Degrees (~150 m)")
    args = parser.parse_args()

    # One MultiLineString per usage keeps the file small.
    lines: dict[str, list] = {"main": [], "branch": []}
    for feature in json.loads(args.geojson.read_text(encoding="utf-8"))["features"]:
        usage = feature["properties"].get("usage")
        if usage not in lines or feature["geometry"]["type"] != "LineString":
            continue
        line = simplify([tuple(c) for c in feature["geometry"]["coordinates"]], args.tolerance)
        lines[usage].append([[round(x, 4), round(y, 4)] for x, y in line])
    features = [
        {
            "type": "Feature",
            "properties": {"usage": usage},
            "geometry": {"type": "MultiLineString", "coordinates": parts},
        }
        for usage, parts in lines.items()
    ]

    collection = {
        "type": "FeatureCollection",
        "attribution": "Railway geometry (c) OpenStreetMap contributors, ODbL 1.0",
        "features": features,
    }
    args.out.write_text(json.dumps(collection, separators=(",", ":")), encoding="utf-8")
    vertices = sum(len(part) for f in features for part in f["geometry"]["coordinates"])
    size_kb = args.out.stat().st_size / 1024
    print(f"{sum(len(v) for v in lines.values())} lines, {vertices} vertices, {size_kb:.0f} KB -> {args.out}")


if __name__ == "__main__":
    main()
