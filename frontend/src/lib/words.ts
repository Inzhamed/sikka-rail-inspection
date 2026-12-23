/** The words for following up a finding. Damage is repaired, a joint is checked: see content/joint.ts. */
import { joint } from "@/content/joint";
import { reportWords } from "@/content/reports";
import { ui } from "@/content/ui";
import type { FindingKind, RepairStatus } from "@/lib/api/types";

const DAMAGE = { defect: ui.defect, reports: reportWords, confirm: ui.confirm.deleteDefect, toast: ui.toast };
export type Words = typeof DAMAGE;

const JOINT: Words = {
  defect: { ...ui.defect, ...joint.defect },
  reports: { ...reportWords, ...joint.reports },
  confirm: { ...ui.confirm.deleteDefect, ...joint.confirm },
  toast: { ...ui.toast, ...joint.toast },
};

export const wordsFor = (kind: FindingKind): Words => (kind === "joint" ? JOINT : DAMAGE);

/** A step from one status to another: what the button says, and what the toast says afterwards with the same verb. */
export function statusStep({ defect, toast }: Words, from: RepairStatus, to: RepairStatus) {
  if (to === "false-alarm") return { action: defect.falseAlarm, done: toast.falseAlarm };
  if (from === "resolved" || from === "false-alarm") return { action: defect.reopen, done: toast.defectReopened };
  if (to === "pending") return { action: defect.unschedule, done: toast.repairUnscheduled };
  if (to === "in-progress") return { action: defect.start, done: toast.repairStarted };
  if (to === "resolved") return { action: defect.resolve, done: toast.defectResolved };
  return from === "in-progress"
    ? { action: defect.reschedule, done: toast.repairRescheduled }
    : { action: defect.schedule, done: toast.repairScheduled };
}
