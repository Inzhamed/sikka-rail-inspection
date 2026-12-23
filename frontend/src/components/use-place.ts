import { useRef, useState } from "react";
import { correct } from "@/content/correct";
import { ui } from "@/content/ui";
import type { DefectLocation } from "@/lib/api/types";

export type PlaceField = "lat" | "lng" | "trackId" | "km";
export type PlaceValues = Record<PlaceField, string>;

/** Accepts "36,19": a comma is the decimal sign in French. */
export const toNumber = (text: string) => (text.trim() === "" ? null : Number(text.trim().replace(",", ".")));
const isWithin = (value: number | null, min: number, max: number) => value !== null && value >= min && value <= max;

/** What is wrong, by field. Empty when it can be saved. */
function findErrors({ lat, lng, km }: PlaceValues): Partial<Record<PlaceField, string>> {
  const errors: Partial<Record<PlaceField, string>> = {};
  if (!isWithin(toNumber(lat), -90, 90)) errors.lat = ui.inspect.latitudeInvalid;
  if (!isWithin(toNumber(lng), -180, 180)) errors.lng = ui.inspect.longitudeInvalid;
  if (toNumber(km) !== null && !isWithin(toNumber(km), 0, 10_000)) errors.km = correct.place.kilometreInvalid;
  return errors;
}

/** What is typed in a <PlaceFields>, for the form around it. `typed` is what was in it before, and goes first. */
export function usePlace(initial?: Partial<DefectLocation>, typed?: PlaceValues) {
  const container = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState<PlaceValues>(
    typed ?? {
      lat: initial?.lat?.toString() ?? "",
      lng: initial?.lng?.toString() ?? "",
      trackId: initial?.trackId ?? "",
      km: initial?.kmMarker?.toString() ?? "",
    },
  );
  /** Errors appear after the first try to save, then follow the typing. */
  const [showErrors, setShowErrors] = useState(false);
  const errors = findErrors(values);

  /** The place, or null after saying what is wrong with it and moving the focus there. */
  const read = (): DefectLocation | null => {
    const [wrong] = (["lat", "lng", "km"] as const).filter((key) => errors[key]);
    if (!wrong)
      return {
        lat: toNumber(values.lat)!,
        lng: toNumber(values.lng)!,
        trackId: values.trackId.trim(),
        kmMarker: toNumber(values.km),
      };
    setShowErrors(true);
    container.current?.querySelector<HTMLInputElement>(`[name="${wrong}"]`)?.focus();
    return null;
  };
  const set = (changes: Partial<PlaceValues>) => setValues((current) => ({ ...current, ...changes }));
  return { container, values, set, errors, showErrors, read };
}
