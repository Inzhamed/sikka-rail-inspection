import { lazy, Suspense, useId } from "react";
import { ErrorBoundary } from "@/app/error-boundary";
import { loadPart } from "@/app/load-chunk";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { toNumber, type PlaceField, type usePlace } from "@/components/use-place";
import { ui } from "@/content/ui";
import type { Severity } from "@/lib/api/types";

// Leaflet is only needed once there is something to place.
const LocationPicker = lazy(() =>
  loadPart(() => import("@/components/location-picker").then((module) => ({ default: module.LocationPicker }))),
);

interface PlaceFieldsProps {
  place: ReturnType<typeof usePlace>;
  /** What was found there: its mark is the pin, as on every other map. */
  mark: Severity;
  /** Start close enough to see the track. */
  isClose?: boolean;
}

/** Where a photo was taken, by map, by the device or by typing. */
export function PlaceFields({
  place: { container, values, set, errors, showErrors },
  mark,
  isClose,
}: PlaceFieldsProps) {
  const id = useId();
  const position = !errors.lat && !errors.lng ? { lat: toNumber(values.lat)!, lng: toNumber(values.lng)! } : null;
  const isMissing = !values.lat.trim() && !values.lng.trim();

  const field = (key: PlaceField, label: string, isNumber = false) => {
    const error = showErrors && !isMissing ? errors[key] : undefined;
    const isWrong = showErrors && errors[key] !== undefined;
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-${key}`}>{label}</Label>
        <Input
          id={`${id}-${key}`}
          name={key}
          inputMode={isNumber ? "decimal" : undefined}
          autoComplete="off"
          value={values[key]}
          maxLength={40}
          aria-invalid={isWrong || undefined}
          aria-describedby={isWrong ? `${id}-${error ? key : "missing"}-error` : undefined}
          className={isWrong ? "border-2 border-foreground" : undefined}
          onChange={(event) => set({ [key]: event.target.value })}
        />
        {error && (
          <p id={`${id}-${key}-error`} className="text-sm">
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <div ref={container} className="space-y-4">
      {/* Without the map the place can still be typed, so only the map may be replaced by an error. */}
      <ErrorBoundary>
        <Suspense fallback={<Skeleton className="aspect-[5/3] w-full rounded-none" />}>
          <LocationPicker
            value={position}
            mark={mark}
            isClose={isClose}
            onChange={(next) => set({ lat: next.lat.toFixed(5), lng: next.lng.toFixed(5) })}
          />
        </Suspense>
      </ErrorBoundary>
      {showErrors && isMissing && (
        <p id={`${id}-missing-error`} role="alert" className="font-semibold">
          {ui.inspect.locationMissing}
        </p>
      )}
      <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4">
        {field("lat", ui.inspect.latitude, true)}
        {field("lng", ui.inspect.longitude, true)}
        {field("trackId", `${ui.inspect.track} (${ui.common.optional})`)}
        {field("km", `${ui.inspect.kilometre} (${ui.common.optional})`, true)}
      </div>
    </div>
  );
}
