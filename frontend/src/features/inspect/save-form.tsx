import { lazy, Suspense, useId, useRef, useState, type FormEvent } from "react";
import { ErrorBoundary } from "@/app/error-boundary";
import { loadPart } from "@/app/load-chunk";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ui } from "@/content/ui";
import { useSaveFinding } from "@/features/inspect/queries";
import { slowUpload } from "@/features/inspect/slow-upload";
import { strings } from "@/features/inspect/strings";
import type { Analysis, DefectLocation, Severity } from "@/lib/api/types";
import { ApiError } from "@/lib/api/error";
import type { Sample } from "@/lib/stored";

// Leaflet is only needed once there is something to place.
const LocationPicker = lazy(() =>
  loadPart(() => import("@/features/inspect/location-picker").then((module) => ({ default: module.LocationPicker }))),
);

type Field = "lat" | "lng" | "trackId" | "km" | "description";
type Values = Record<Field, string>;

/** Accepts "36,19": a comma is the decimal sign in French. */
const toNumber = (text: string) => (text.trim() === "" ? null : Number(text.trim().replace(",", ".")));
const isWithin = (value: number | null, min: number, max: number) => value !== null && value >= min && value <= max;

/** What is wrong, by field. Empty when it can be saved. */
function findErrors({ lat, lng, km }: Values): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  if (!isWithin(toNumber(lat), -90, 90)) errors.lat = ui.inspect.latitudeInvalid;
  if (!isWithin(toNumber(lng), -180, 180)) errors.lng = ui.inspect.longitudeInvalid;
  if (toNumber(km) !== null && !isWithin(toNumber(km), 0, 10_000)) errors.km = strings.kilometreInvalid;
  return errors;
}

interface SaveFormProps {
  /** What to save. It changes when the same photo is inspected again, and what was typed stays. */
  finding: Analysis | Sample;
  isJoint: boolean;
  /** Its mark is the pin on the map, as on every other map. */
  severity: Severity | null;
  /** A made-up place, for test photos. */
  place?: DefectLocation;
  onInspectAgain: () => void;
  isInspecting: boolean;
}

/** Where the photo was taken, by map, by the device or by typing, then save. */
export function SaveForm({ finding, isJoint, severity, place, onInspectAgain, isInspecting }: SaveFormProps) {
  const navigate = useNavigate();
  const save = useSaveFinding();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Values>({
    lat: place?.lat.toString() ?? "",
    lng: place?.lng.toString() ?? "",
    trackId: place?.trackId ?? "",
    km: place?.kmMarker?.toString() ?? "",
    description: "",
  });
  /** Errors appear after the first try to save, then follow the typing. */
  const [showErrors, setShowErrors] = useState(false);
  const errors = findErrors(values);
  const lat = toNumber(values.lat);
  const lng = toNumber(values.lng);
  const position = !errors.lat && !errors.lng ? { lat: lat!, lng: lng! } : null;
  const isMissing = !values.lat.trim() && !values.lng.trim();

  const set = (changes: Partial<Values>) => setValues((current) => ({ ...current, ...changes }));

  const submit = () =>
    save.mutate(
      {
        finding,
        location: { ...position!, trackId: values.trackId.trim(), kmMarker: toNumber(values.km) },
        description: values.description.trim(),
      },
      {
        onSuccess: (defect) => {
          toast(isJoint ? ui.toast.jointSaved : ui.toast.defectSaved);
          navigate(`/map?defect=${defect.id}`);
        },
      },
    );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const [wrong] = (["lat", "lng", "km"] as const).filter((key) => errors[key]);
    if (!wrong) return submit();
    setShowErrors(true);
    form.current?.querySelector<HTMLInputElement>(`[name="${wrong}"]`)?.focus();
  };

  const field = (key: Field, label: string, isNumber = false) => {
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

  // The server forgets an unsaved result after an hour, and a new demo session can't see the old one.
  const isExpired = save.error instanceof ApiError && save.error.status === 404;
  const action = isJoint ? "saveJoint" : "saveDefect";
  const [idle, saving] = isJoint
    ? [ui.inspect.saveJoint, ui.inspect.savingJoint]
    : [ui.inspect.save, ui.inspect.saving];

  return (
    <form ref={form} noValidate onSubmit={onSubmit} className="space-y-4">
      <div>
        <h2 tabIndex={-1} data-page-heading="" className="scroll-mt-20 text-xl font-semibold">
          {ui.inspect.where}
        </h2>
        <p className="mt-1 text-muted-foreground">{place ? ui.inspect.locationFromSample : ui.inspect.locationHint}</p>
      </div>
      {/* Without the map the place can still be typed, so only the map may be replaced by an error. */}
      <ErrorBoundary>
        <Suspense fallback={<Skeleton className="aspect-[5/3] w-full rounded-none" />}>
          <LocationPicker
            value={position}
            mark={severity ?? "low"}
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
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-note`}>{`${ui.inspect.note} (${ui.common.optional})`}</Label>
        <Textarea
          id={`${id}-note`}
          placeholder={isJoint ? strings.jointNotePlaceholder : ui.inspect.notePlaceholder}
          value={values.description}
          maxLength={2000}
          onChange={(event) => set({ description: event.target.value })}
        />
      </div>
      {isExpired ? (
        <InlineNotice
          tone="problem"
          action={{
            label: ui.inspect.inspectAgain,
            onClick: () => {
              save.reset();
              onInspectAgain();
            },
          }}
        >
          {ui.errors.photo.expired}
        </InlineNotice>
      ) : (
        save.isError && (
          <ErrorNotice error={save.error} action={action} onRetry={submit}>
            {slowUpload(save.error, action)}
          </ErrorNotice>
        )
      )}
      <Button type="submit" size="lg" className="w-full" disabled={save.isPending || isInspecting}>
        {save.isPending ? saving : idle}
      </Button>
    </form>
  );
}
