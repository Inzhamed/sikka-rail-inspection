/**
 * A joint is a normal part of the track: it is checked, not repaired. These replace the words with the same name in
 * ui.ts (`defect`, `reports`, `confirm.deleteDefect` and `toast`) when a record is about a joint: see lib/words.ts.
 * A file of its own, because ui.ts is part of what every page loads and these are only needed on two.
 */
export const joint = {
  defect: {
    repair: "Check",
    schedule: "Schedule check",
    start: "Start check",
    reschedule: "Reschedule check",
    unschedule: "Unschedule check",
    reopen: "Reopen joint",
    delete: "Delete joint",
  },
  reports: {
    defaultTitle: (joint: string, place: string) => `${joint} check, ${place}`,
    markResolved: "Mark the joint as resolved",
    sheet: "Check report",
  },
  confirm: { confirm: "Delete joint", cancel: "Keep joint" },
  toast: {
    repairScheduled: "Check scheduled",
    repairStarted: "Check started",
    repairRescheduled: "Check rescheduled",
    repairUnscheduled: "Check unscheduled",
    defectResolved: "Joint marked as resolved",
    defectReopened: "Joint reopened",
    defectDeleted: "Joint deleted",
    dateChanged: (date: string | null) => (date ? `Check planned for ${date}` : "Planned date removed"),
    reportFiledAndResolved: "Report filed, joint marked as resolved",
  },
};
