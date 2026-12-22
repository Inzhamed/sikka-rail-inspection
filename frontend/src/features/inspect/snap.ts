import type { GeoJsonObject, MultiLineString, Position } from "geojson";

export interface LatLng {
  lat: number;
  lng: number;
}

const KM_PER_DEGREE = 111.2;

/** The closest point on the rail lines, or null when none is within `maxKm`. Flat geometry: fine over a few km. */
export function snapToNetwork(point: LatLng, network: GeoJsonObject, maxKm: number): LatLng | null {
  const lngScale = Math.cos((point.lat * Math.PI) / 180) * KM_PER_DEGREE;
  /** Kilometres east and north of the point. */
  const local = ([lng, lat]: Position) => [(lng - point.lng) * lngScale, (lat - point.lat) * KM_PER_DEGREE];

  let best: { x: number; y: number } | null = null;
  let bestKm = maxKm;
  for (const line of linesOf(network)) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = local(line[i - 1]);
      const [bx, by] = local(line[i]);
      const [dx, dy] = [bx - ax, by - ay];
      const length = dx * dx + dy * dy;
      const along = length ? Math.min(Math.max(-(ax * dx + ay * dy) / length, 0), 1) : 0;
      const [x, y] = [ax + along * dx, ay + along * dy];
      const km = Math.hypot(x, y);
      if (km <= bestKm) [best, bestKm] = [{ x, y }, km];
    }
  }
  return best && { lat: point.lat + best.y / KM_PER_DEGREE, lng: point.lng + best.x / lngScale };
}

function linesOf(network: GeoJsonObject): Position[][] {
  const { features = [] } = network as { features?: { geometry: MultiLineString }[] };
  return features.flatMap(({ geometry }) => geometry.coordinates);
}
