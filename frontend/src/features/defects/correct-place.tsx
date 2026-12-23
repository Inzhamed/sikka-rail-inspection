import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { PlaceFields } from "@/components/place-fields";
import { Button } from "@/components/ui/button";
import { usePlace } from "@/components/use-place";
import { correct } from "@/content/correct";
import { useUpdateDefect } from "@/features/defects/queries";
import { isConflict } from "@/lib/api/error";
import type { DefectDetail, DefectLocation } from "@/lib/api/types";

/** A button that opens the place of a defect for correction. */
export function CorrectPlace({ defect }: { defect: DefectDetail }) {
  const update = useUpdateDefect(defect.id);
  /** The place that was on screen when the form was opened. Null while it is closed. */
  const [seen, setSeen] = useState<DefectLocation | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !seen) button.current?.focus();
    wasOpen.current = seen !== null;
  }, [seen]);

  const save = (location: DefectLocation) => {
    if (!seen || isSame(location, seen)) return setSeen(null);
    update.mutate(
      { location, seen: { location: seen } },
      {
        onSuccess: () => {
          toast(correct.place.done);
          setSeen(null);
        },
        // A colleague moved it first. Their place is on screen now, so what was typed here has to be thought over.
        onError: (error) => isConflict(error) && setSeen(null),
      },
    );
  };

  return (
    <>
      {seen ? (
        <PlaceForm
          initial={seen}
          defect={defect}
          isSaving={update.isPending}
          onSave={save}
          onCancel={() => {
            update.reset();
            setSeen(null);
          }}
        />
      ) : (
        <Button
          ref={button}
          variant="outline"
          size="sm"
          onClick={() => {
            update.reset();
            setSeen(defect.location);
          }}
        >
          {correct.place.action}
        </Button>
      )}
      {update.isError && <ErrorNotice error={update.error} action="updateDefect" />}
    </>
  );
}

const isSame = (a: DefectLocation, b: DefectLocation) =>
  a.lat === b.lat && a.lng === b.lng && a.trackId === b.trackId && a.kmMarker === b.kmMarker;

interface PlaceFormProps {
  initial: DefectLocation;
  defect: DefectDetail;
  isSaving: boolean;
  onSave: (location: DefectLocation) => void;
  onCancel: () => void;
}

function PlaceForm({ initial, defect, isSaving, onSave, onCancel }: PlaceFormProps) {
  const place = usePlace(initial);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const location = place.read();
    if (location && !isSaving) onSave(location);
  };

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4 border-t pt-4">
      <div>
        <h4 ref={heading} tabIndex={-1} className="scroll-mt-20 font-semibold outline-none">
          {correct.place.title}
        </h4>
        <p className="text-muted-foreground">{correct.place.hint}</p>
      </div>
      <PlaceFields place={place} mark={defect.severity} />
      <div className="grid grid-cols-2 gap-2">
        <Button type="submit" size="sm" aria-disabled={isSaving}>
          {isSaving ? correct.place.saving : correct.place.save}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          {correct.place.cancel}
        </Button>
      </div>
    </form>
  );
}
