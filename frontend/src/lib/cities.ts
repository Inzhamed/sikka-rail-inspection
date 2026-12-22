/** Cities on the rail network, to name a place that is only known by its coordinates. */
import { ui } from "@/content/ui";
import type { DefectLocation } from "@/lib/api/types";

export interface City {
  name: string;
  lat: number;
  lng: number;
  /** Where the name goes on a map, away from the lines that leave the station. */
  side: "top" | "right" | "bottom" | "left";
  /** Drawn from this zoom level. Close neighbours of a larger city wait until there is room. */
  from: number;
}

const ALWAYS = 0;
/** The whole network on a phone wider than 360 px, on a tablet, on a wide screen, and one region. */
const PHONE = 5.5;
const TABLET = 6;
const WIDE = 6.5;
const REGION = 7.25;

/** Written by hand. The first 24 are also in backend/scripts/make_samples.py, so both name the same places. */
export const CITIES: City[] = [
  { name: "Algiers", lat: 36.754, lng: 3.059, side: "top", from: ALWAYS },
  { name: "Annaba", lat: 36.9, lng: 7.767, side: "top", from: ALWAYS },
  { name: "Batna", lat: 35.556, lng: 6.174, side: "left", from: TABLET },
  { name: "Béchar", lat: 31.617, lng: -2.217, side: "right", from: ALWAYS },
  { name: "Biskra", lat: 34.85, lng: 5.728, side: "right", from: TABLET },
  { name: "Blida", lat: 36.47, lng: 2.828, side: "left", from: REGION },
  { name: "Bordj Bou Arréridj", lat: 36.073, lng: 4.761, side: "bottom", from: REGION },
  { name: "Bouira", lat: 36.375, lng: 3.902, side: "bottom", from: REGION },
  { name: "Chlef", lat: 36.165, lng: 1.335, side: "top", from: TABLET },
  { name: "Constantine", lat: 36.365, lng: 6.615, side: "right", from: PHONE },
  { name: "Djelfa", lat: 34.67, lng: 3.263, side: "right", from: ALWAYS },
  { name: "Khemis Miliana", lat: 36.261, lng: 2.22, side: "bottom", from: REGION },
  { name: "M'Sila", lat: 35.706, lng: 4.542, side: "bottom", from: WIDE },
  { name: "Oran", lat: 35.697, lng: -0.631, side: "left", from: ALWAYS },
  { name: "Relizane", lat: 35.737, lng: 0.556, side: "bottom", from: WIDE },
  { name: "Saïda", lat: 34.83, lng: 0.152, side: "bottom", from: WIDE },
  { name: "Sétif", lat: 36.191, lng: 5.414, side: "bottom", from: TABLET },
  { name: "Sidi Bel Abbès", lat: 35.19, lng: -0.631, side: "right", from: REGION },
  { name: "Skikda", lat: 36.876, lng: 6.909, side: "top", from: WIDE },
  { name: "Souk Ahras", lat: 36.286, lng: 7.951, side: "right", from: REGION },
  { name: "Tébessa", lat: 35.404, lng: 8.124, side: "left", from: TABLET },
  { name: "Tizi Ouzou", lat: 36.712, lng: 4.046, side: "top", from: WIDE },
  { name: "Tlemcen", lat: 34.878, lng: -1.315, side: "bottom", from: TABLET },
  { name: "Touggourt", lat: 33.1, lng: 6.067, side: "right", from: ALWAYS },
  { name: "Béjaïa", lat: 36.751, lng: 5.064, side: "top", from: TABLET },
  { name: "Mostaganem", lat: 35.931, lng: 0.089, side: "top", from: REGION },
];

/** Past this, "near" would be misleading, so the distance is written out. */
const NEAR_KM = 30;
const EARTH_RADIUS_KM = 6371;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

type Point = Pick<DefectLocation, "lat" | "lng">;

/** Great-circle distance in kilometres. */
export function distanceKm(a: Point, b: Point): number {
  const lat = Math.sin(radians(b.lat - a.lat) / 2) ** 2;
  const lng = Math.sin(radians(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(lat + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * lng));
}

export function nearestCity(point: Point): { city: City; km: number } {
  return CITIES.map((city) => ({ city, km: distanceKm(point, city) })).reduce((best, next) =>
    next.km < best.km ? next : best,
  );
}

/** "near Sétif", or "85 km from Djelfa" where there is no city around. */
export function placeName(point: Point): string {
  const { city, km } = nearestCity(point);
  return km <= NEAR_KM ? ui.common.near(city.name) : ui.common.distanceFrom(Math.round(km), city.name);
}

/** "Line 1, km 280.1", as far as it is known. Empty when neither was entered. */
export const lineName = ({ trackId, kmMarker }: DefectLocation): string =>
  [trackId, kmMarker !== null && ui.common.kilometre(Number(kmMarker.toFixed(1)))].filter(Boolean).join(", ");
