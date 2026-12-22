import type { RepairStatus } from "@/lib/api/types";
import { STATUS } from "@/lib/severity";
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
      <span className="flex gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((segment) => (
          <span
            key={segment}
            data-filled={segment <= segments}
            className={cn("h-1.5 w-3.5 border border-foreground", segment <= segments && "bg-foreground")}
          />
        ))}
      </span>
      <span className={cn(compact && "sr-only")}>{label}</span>
    </span>
  );
}
