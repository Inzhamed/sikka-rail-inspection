import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { InlineNotice } from "@/components/inline-notice";
import { PlaceFields } from "@/components/place-fields";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePlace } from "@/components/use-place";
import { correct } from "@/content/correct";
import { ui } from "@/content/ui";
import { useSaveFinding } from "@/features/inspect/queries";
import { slowUpload } from "@/features/inspect/slow-upload";
import { strings } from "@/features/inspect/strings";
import { ApiError } from "@/lib/api/error";
import type { Analysis, DefectLocation, MissedType, Severity } from "@/lib/api/types";
import type { Sample } from "@/lib/stored";

/** The damage a person can report, with the severity the server gives it. */
const MISSED: [MissedType, Severity][] = [
  ["Squats", "high"],
  ["SSquats", "medium"],
];

interface SaveFormProps {
  /** What to save. It changes when the same photo is inspected again, and what was typed stays. */
  finding: Analysis | Sample;
  isJoint: boolean;
  /** The person sees damage that the model did not find, and says what it is. */
  isMissed: boolean;
  /** Its mark is the pin on the map, as on every other map. */
  severity: Severity | null;
  /** A made-up place, for test photos. */
  place?: DefectLocation;
  onInspectAgain: () => void;
  isInspecting: boolean;
}

/** Where the photo was taken and a note, then save. For damage the model missed, also what it is. */
export function SaveForm(props: SaveFormProps) {
  const { finding, isMissed, severity, place: initialPlace, onInspectAgain, isInspecting } = props;
  const isJoint = props.isJoint && !isMissed;
  const navigate = useNavigate();
  const save = useSaveFinding();
  const id = useId();
  const place = usePlace(initialPlace);
  const [description, setDescription] = useState("");
  const [missedType, setMissedType] = useState<MissedType | null>(null);
  const [showTypeMissing, setShowTypeMissing] = useState(false);
  const firstType = useRef<HTMLInputElement>(null);
  const typeHeading = useRef<HTMLHeadingElement>(null);
  // The button that asks for this can be a whole photo further up.
  useEffect(() => {
    if (isMissed) typeHeading.current?.focus();
  }, [isMissed]);

  const submit = () => {
    if (isMissed && !missedType) {
      setShowTypeMissing(true);
      firstType.current?.focus();
      return;
    }
    const location = place.read();
    if (!location) return;
    save.mutate(
      { finding, location, description: description.trim(), missedType: isMissed ? missedType : null },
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
          {initialPlace ? ui.inspect.locationFromSample : ui.inspect.locationHint}
        </p>
      </div>
      <PlaceFields place={place} mark={isMissed ? missedSeverity : (severity ?? "low")} />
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
