import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { format } from "date-fns";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { InlineNotice } from "@/components/inline-notice";
import { PlaceFields } from "@/components/place-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePlace } from "@/components/use-place";
import { correct } from "@/content/correct";
import { ui } from "@/content/ui";
import { useSaveFinding } from "@/features/inspect/queries";
import { slowUpload } from "@/features/inspect/slow-upload";
import { OLDEST_PHOTO, type PhotoOrigin } from "@/features/inspect/photo-origin";
import { strings } from "@/features/inspect/strings";
import { useUnsaved, type FormState, type PhotoKey } from "@/features/inspect/unsaved";
import { ApiError } from "@/lib/api/error";
import type { Analysis, DefectLocation, MissedType, Severity } from "@/lib/api/types";
import type { Sample } from "@/lib/stored";

/** The damage a person can report, with the severity the server gives it. */
const MISSED: [MissedType, Severity][] = [
  ["Squats", "high"],
  ["SSquats", "medium"],
];

/** Date and time here, as the browser's own field writes them. */
const toField = (moment: string | number) => format(new Date(moment), "yyyy-MM-dd'T'HH:mm");

interface SaveFormProps {
  photo: PhotoKey;
  /** What to save. It changes when the same photo is inspected again, and what was typed stays. */
  finding: Analysis | Sample;
  isJoint: boolean;
  /** The person sees damage that the model did not find, and says what it is. */
  isMissed: boolean;
  /** Its mark is the pin on the map, as on every other map. */
  severity: Severity | null;
  /** A made-up place, for test photos. */
  place?: DefectLocation;
  /** What the photo itself says. Not for test photos, which say nothing. */
  origin?: PhotoOrigin;
  onInspectAgain: () => void;
  isInspecting: boolean;
}

/** Where the photo was taken and a note, then save. For damage the model missed, also what it is. */
export function SaveForm(props: SaveFormProps) {
  const { finding, isMissed, severity, place: samplePlace, origin, photo, onInspectAgain, isInspecting } = props;
  const isJoint = props.isJoint && !isMissed;
  const navigate = useNavigate();
  const save = useSaveFinding();
  const id = useId();
  const unsaved = useUnsaved();
  /** What was typed before the page was left. */
  const [left] = useState(() => {
    const last = unsaved.read();
    return last?.photo === photo ? last.form : undefined;
  });
  const place = usePlace(samplePlace ?? origin?.place ?? undefined, left?.place);
  const [description, setDescription] = useState(left?.description ?? "");
  const [missedType, setMissedType] = useState<MissedType | null>(left?.missedType ?? null);
  const dateFromPhoto = origin?.takenAt ? toField(origin.takenAt) : "";
  const [takenAt, setTakenAt] = useState(left?.takenAt ?? dateFromPhoto);
  const isDateFromPhoto = takenAt !== "" && takenAt === dateFromPhoto;
  const [showDateWrong, setShowDateWrong] = useState(false);
  const dateField = useRef<HTMLInputElement>(null);
  const isPlaceFromPhoto =
    origin?.place != null &&
    place.values.lat === String(origin.place.lat) &&
    place.values.lng === String(origin.place.lng);
  const [showTypeMissing, setShowTypeMissing] = useState(false);
  const firstType = useRef<HTMLInputElement>(null);
  const typeHeading = useRef<HTMLHeadingElement>(null);
  // The button that asks for this can be a whole photo further up.
  useEffect(() => {
    if (isMissed) typeHeading.current?.focus();
  }, [isMissed]);

  const typed: FormState = { place: place.values, takenAt, description, missedType };
  const text = JSON.stringify(typed);
  const [untouched] = useState(text);
  const isTouched = left !== undefined || text !== untouched;
  useEffect(() => {
    if (isTouched) unsaved.keep(photo, { form: JSON.parse(text) as FormState });
  }, [isTouched, text, photo, unsaved]);
  // Nothing outlives the tab, so the browser asks before it closes on something that was typed.
  useEffect(() => {
    if (!isTouched) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isTouched]);

  const submit = () => {
    if (isMissed && !missedType) {
      setShowTypeMissing(true);
      firstType.current?.focus();
      return;
    }
    const location = place.read();
    if (!location) return;
    // Half a date reads as empty. It is not saved as if there was none.
    const moment = takenAt ? Date.parse(takenAt) : null;
    const isImpossible = moment !== null && !(moment >= OLDEST_PHOTO && moment <= Date.now());
    if (isImpossible || dateField.current?.validity.badInput) {
      setShowDateWrong(true);
      dateField.current?.focus();
      return;
    }
    save.mutate(
      {
        photo,
        finding,
        location,
        description: description.trim(),
        missedType: isMissed ? missedType : null,
        photoTakenAt: moment === null ? null : new Date(moment).toISOString(),
      },
      {
        onSuccess: (defect) => {
          toast(isJoint ? ui.toast.jointSaved : ui.toast.defectSaved);
          navigate(`/map?defect=${defect.id}`);
        },
      },
    );
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  // The server forgets an unsaved result after an hour, and a new demo session can't see the old one.
  const isExpired = save.error instanceof ApiError && save.error.status === 404;
  const action = isJoint ? "saveJoint" : "saveDefect";
  const [idle, saving] = isJoint
    ? [ui.inspect.saveJoint, ui.inspect.savingJoint]
    : [ui.inspect.save, ui.inspect.saving];
  const missedSeverity = MISSED.find(([type]) => type === missedType)?.[1] ?? "high";

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4">
      {isMissed && (
        <fieldset
          className="space-y-1"
          aria-describedby={showTypeMissing && !missedType ? `${id}-type-error` : undefined}
        >
          <legend className="mb-1">
            <h2 ref={typeHeading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold outline-none">
              {correct.missed.type}
            </h2>
          </legend>
          {MISSED.map(([type], index) => (
            <label key={type} className="flex cursor-pointer gap-3 py-1.5">
              <input
                ref={index === 0 ? firstType : undefined}
                type="radio"
                name={`${id}-type`}
                className="mt-0.5 size-[1.125rem] shrink-0 accent-[rgb(var(--ring))]"
                checked={type === missedType}
                onChange={() => setMissedType(type)}
              />
              <span>
                {ui.classes[type].name}
                <span className="block text-sm text-muted-foreground">{ui.classes[type].explanation}</span>
              </span>
            </label>
          ))}
          {showTypeMissing && !missedType && (
            <p id={`${id}-type-error`} role="alert" className="font-semibold">
              {correct.missed.typeMissing}
            </p>
          )}
        </fieldset>
      )}
      <div>
        <h2 tabIndex={-1} data-page-heading="" className="scroll-mt-20 text-xl font-semibold">
          {ui.inspect.where}
        </h2>
        <p className="mt-1 text-muted-foreground">
          {samplePlace
            ? ui.inspect.locationFromSample
            : isPlaceFromPhoto
              ? strings.placeFromPhoto
              : ui.inspect.locationHint}
        </p>
      </div>
      <PlaceFields place={place} mark={isMissed ? missedSeverity : (severity ?? "low")} isClose={isPlaceFromPhoto} />
      {origin && (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-taken`}>{`${ui.defect.photoTaken} (${ui.common.optional})`}</Label>
          <Input
            ref={dateField}
            id={`${id}-taken`}
            type="datetime-local"
            // Not a controlled value: a date that is half typed reads as empty, and would be emptied.
            defaultValue={takenAt}
            max={toField(Date.now())}
            aria-invalid={showDateWrong || undefined}
            aria-describedby={showDateWrong || isDateFromPhoto ? `${id}-taken-hint` : undefined}
            className={showDateWrong ? "border-2 border-foreground" : undefined}
            onChange={({ target }) => {
              setShowDateWrong(false);
              setTakenAt(target.value);
            }}
          />
          {showDateWrong ? (
            <p id={`${id}-taken-hint`} role="alert" className="font-semibold">
              {strings.dateWrong}
            </p>
          ) : (
            isDateFromPhoto && (
              <p id={`${id}-taken-hint`} className="text-sm text-muted-foreground">
                {strings.dateFromPhoto}
              </p>
            )
          )}
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-note`}>{`${ui.inspect.note} (${ui.common.optional})`}</Label>
        <Textarea
          id={`${id}-note`}
          placeholder={isJoint ? strings.jointNotePlaceholder : ui.inspect.notePlaceholder}
          value={description}
          maxLength={2000}
          onChange={(event) => setDescription(event.target.value)}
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
