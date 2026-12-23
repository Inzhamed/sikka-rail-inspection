import { format } from "date-fns";
import { useId, useState } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { correct } from "@/content/correct";
import { ui } from "@/content/ui";
import { useUpdateDefect } from "@/features/defects/queries";
import { useSavedField } from "@/features/defects/use-saved-field";
import type { DefectDetail, RepairStatus, Severity } from "@/lib/api/types";
import { formatDate } from "@/lib/dates";
import { MARKS, SEVERITIES, STATUS, isOpen } from "@/lib/severity";
import { statusStep, wordsFor } from "@/lib/words";

/** The planned date is a day, not a moment. Noon keeps it the same day in every time zone near this one. */
const toDay = (iso: string | null) => iso?.slice(0, 10) ?? "";
const fromDay = (day: string) => (day ? `${day}T12:00:00Z` : null);

/** What the repair needs next: the steps, then who does it and when. */
export function DefectWorkflow({ defect }: { defect: DefectDetail }) {
  const id = useId();
  // One mutation per control: saving the team must not disable the status buttons under the pointer.
  const status = useUpdateDefect(defect.id);
  const severity = useUpdateDefect(defect.id);
  const team = useUpdateDefect(defect.id);
  const date = useUpdateDefect(defect.id);
  const failed = [status, severity, team, date].find((mutation) => mutation.isError);
  const words = wordsFor(defect.kind);

  const moveTo = (next: RepairStatus) => {
    if (status.isPending) return;
    status.mutate(
      { status: next, seen: { status: defect.status } },
      { onSuccess: () => toast(statusStep(words, defect.status, next).done) },
    );
  };
  const teamField = useSavedField(defect.assignedTo ?? "", (name, seen) =>
    team
      .mutateAsync({ assignedTo: name || null, seen: { assignedTo: seen || null } })
      .then(() => toast(ui.toast.teamChanged(name))),
  );
  const dateField = useSavedField(toDay(defect.scheduledFor), (day, seen) => {
    const scheduledFor = fromDay(day);
    return date
      .mutateAsync({ scheduledFor, seen: { scheduledFor: fromDay(seen) } })
      .then(() => toast(words.toast.dateChanged(scheduledFor && formatDate(scheduledFor))));
  });

  /** Said when the field is left: typing the year 2027 passes through the years 2, 20 and 202. */
  const [isPastDate, setIsPastDate] = useState(false);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {STATUS[defect.status].next.map((next, index) => (
          <Button
            // By position: after a step, the focus stays on the button that offers the next one.
            key={index}
            variant={index === 0 && isOpen(defect) ? "default" : "outline"}
            size="sm"
            // Not `disabled`, which would drop the focus.
            aria-disabled={status.isPending}
            onClick={() => moveTo(next)}
          >
            {statusStep(words, defect.status, next).action}
          </Button>
        ))}
        {isOpen(defect) && (
          <ButtonLink variant="outline" size="sm" to={`/reports?defect=${defect.id}`}>
            {ui.defect.fileReport}
          </ButtonLink>
        )}
      </div>
      {failed && <ErrorNotice error={failed.error} action="updateDefect" />}

      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        {(defect.status === "scheduled" || defect.status === "in-progress") && (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-date`}>{ui.defect.planned}</Label>
            <Input
              id={`${id}-date`}
              type="date"
              // Not a controlled value: a date that is half typed reads as empty, and would be emptied.
              defaultValue={dateField.value}
              min={format(new Date(), "yyyy-MM-dd")}
              aria-invalid={isPastDate}
              aria-describedby={isPastDate ? `${id}-date-error` : undefined}
              onChange={({ target }) => {
                setIsPastDate(false);
                // A day that can't be saved also takes back the one typed before it.
                dateField.change(target.validity.valid ? target.value : toDay(defect.scheduledFor));
              }}
              onBlur={({ target }) => {
                // The date of a repair that is late may stay.
                setIsPastDate(target.validity.rangeUnderflow && target.value !== toDay(defect.scheduledFor));
                dateField.save();
              }}
            />
            {isPastDate && (
              <p id={`${id}-date-error`} role="alert" className="font-semibold">
                {correct.pastDate}
              </p>
            )}
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-team`}>{ui.defect.team}</Label>
          <Input
            id={`${id}-team`}
            value={teamField.value}
            placeholder={ui.defect.teamPlaceholder}
            maxLength={80}
            onChange={(event) => teamField.change(event.target.value)}
            onBlur={teamField.save}
            onKeyDown={(event) => event.key === "Enter" && teamField.save()}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-severity`}>{ui.severity.label}</Label>
          <Select
            value={defect.severity}
            onValueChange={(value) =>
              severity.mutate(
                { severity: value as Severity, seen: { severity: defect.severity } },
                { onSuccess: () => toast(ui.toast.severityChanged(MARKS[value as Severity].label)) },
              )
            }
            disabled={severity.isPending}
          >
            <SelectTrigger id={`${id}-severity`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SEVERITIES.map((value) => (
                <SelectItem key={value} value={value}>
                  {MARKS[value].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
