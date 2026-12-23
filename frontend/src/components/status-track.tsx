import type { RepairStatus } from "@/lib/api/types";
import { REPAIR_STEPS, STATUS } from "@/lib/severity";
import { cn } from "@/lib/utils";

interface StatusTrackProps {
  status: RepairStatus;
  /** Hides the word on screen. Screen readers still get it. */
  compact?: boolean;
  className?: string;
}

/** How far the repair is: three segments, filled 0 to 3. Always ink, so it never competes with severity. */
export function StatusTrack({ status, compact = false, className }: StatusTrackProps) {
  const { label, segments } = STATUS[status];
  return (
    <span className={cn("inline-flex items-center gap-2 whitespace-nowrap", className)}>
      {segments !== null && (
        <span className="flex gap-0.5" aria-hidden="true">
          {[1, 2, 3].map((segment) => (
            <span
              key={segment}
              data-filled={segment <= segments}
              className={cn("h-1.5 w-3.5 border border-foreground", segment <= segments && "bg-foreground")}
            />
          ))}
        </span>
      )}
      <span className={cn(compact && segments !== null && "sr-only")}>{label}</span>
    </span>
  );
}

/** The same track at full width with every step named, for the detail of one defect. Say the status next to it. */
export function StatusSteps({ status, className }: Omit<StatusTrackProps, "compact">) {
  const { segments } = STATUS[status];
  if (segments === null) return null;
  return (
    <div className={className} aria-hidden="true">
      <div className="flex gap-1 text-sm">
        {REPAIR_STEPS.slice(1).map((step, index) => (
          <div key={step} className="flex-1">
            <div
              data-filled={index < segments}
              className={cn("h-2 border border-foreground", index < segments && "bg-foreground")}
            />
            <div className={cn("mt-1", index >= segments && "text-muted-foreground")}>{STATUS[step].label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
