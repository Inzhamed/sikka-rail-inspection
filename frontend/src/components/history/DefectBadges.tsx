import { FlaskConical } from "lucide-react";
import { STATUS_LABEL, capitalize } from "@/lib/defects";
import type { Defect, RepairStatus, Severity } from "@/lib/types";
import { cn } from "@/lib/utils";

const pill = "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium";

const SEVERITY_CLASS: Record<Severity, string> = {
  critical: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  high: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  medium: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  low: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
};

const STATUS_CLASS: Record<RepairStatus, string> = {
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  scheduled: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  "in-progress": "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300",
  resolved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
};

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  return <span className={cn(pill, SEVERITY_CLASS[severity], className)}>{capitalize(severity)}</span>;
}

export function StatusBadge({ status, className }: { status: RepairStatus; className?: string }) {
  return <span className={cn(pill, STATUS_CLASS[status], className)}>{STATUS_LABEL[status]}</span>;
}

/** Marks records that are not real inspection results. */
export function SourceBadge({ defect }: { defect: Defect }) {
  if (defect.source === "seed") {
    return (
      <span
        className={cn(pill, "bg-muted text-muted-foreground")}
        title="Real model output on a test image; location and follow-up are simulated"
      >
        Sample data
      </span>
    );
  }
  if (defect.isDemo) {
    return (
      <span className={cn(pill, "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300")}>
        <FlaskConical className="h-3 w-3" />
        Demo
      </span>
    );
  }
  return null;
}
