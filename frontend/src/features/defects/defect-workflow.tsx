import { useId, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ui } from "@/content/ui";
import { useUpdateDefect } from "@/features/defects/queries";
import type { DefectDetail, RepairStatus, Severity } from "@/lib/api/types";
import { formatDate } from "@/lib/dates";
import { MARKS, SEVERITIES, STATUS, isOpen, statusAction } from "@/lib/severity";

/** Same verb as the button that was pressed. */
function statusToast(from: RepairStatus, to: RepairStatus): string {
  const { toast: copy } = ui;
  if (from === "resolved") return copy.defectReopened;
  if (to === "pending") return copy.repairUnscheduled;
  if (to === "scheduled") return from === "in-progress" ? copy.repairRescheduled : copy.repairScheduled;
  return to === "in-progress" ? copy.repairStarted : copy.defectResolved;
}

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
  const [teamName, setTeamName] = useState(defect.assignedTo ?? "");
  const failed = [status, severity, team, date].find((mutation) => mutation.isError);

  const moveTo = (next: RepairStatus) => {
    if (status.isPending) return;
    status.mutate({ status: next }, { onSuccess: () => toast(statusToast(defect.status, next)) });
  };
  const saveTeam = () => {
    const next = teamName.trim();
    if (next === (defect.assignedTo ?? "")) return;
    team.mutate({ assignedTo: next || null }, { onSuccess: () => toast(ui.toast.teamChanged(next)) });
  };
  const saveDate = (day: string) => {
    if (day === toDay(defect.scheduledFor)) return;
    const scheduledFor = fromDay(day);
    date.mutate(
      { scheduledFor },
      { onSuccess: () => toast(ui.toast.dateChanged(scheduledFor && formatDate(scheduledFor))) },
    );
  };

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
            {statusAction(defect.status, next)}
          </Button>
        ))}
        {isOpen(defect) && (
          <Button variant="outline" size="sm" asChild>
            <Link to={`/reports?defect=${defect.id}`}>{ui.defect.fileReport}</Link>
          </Button>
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
              // Sent when the field is left: typing a year passes through several valid dates.
              defaultValue={toDay(defect.scheduledFor)}
              onBlur={(event) => event.target.validity.valid && saveDate(event.target.value)}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-team`}>{ui.defect.team}</Label>
          <Input
            id={`${id}-team`}
            value={teamName}
            placeholder={ui.defect.teamPlaceholder}
            maxLength={80}
            onChange={(event) => setTeamName(event.target.value)}
            onBlur={saveTeam}
            onKeyDown={(event) => event.key === "Enter" && saveTeam()}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-severity`}>{ui.severity.label}</Label>
          <Select
            value={defect.severity}
            onValueChange={(value) =>
              severity.mutate(
                { severity: value as Severity },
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
