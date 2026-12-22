import { SeverityMark } from "@/components/severity-mark";
import { ui } from "@/content/ui";
import type { Severity } from "@/lib/api/types";
import { MARKS, SEVERITIES, markColor } from "@/lib/severity";
import { cn } from "@/lib/utils";

interface SeverityBarProps {
  /** Null until the defects have loaded. A zero would say that nothing needs repair. */
  counts: Record<Severity, number> | null;
  /** Empty means all. */
  selected: Severity[];
  onToggle: (severity: Severity) => void;
  className?: string;
}

/**
 * How many findings of each severity: a length of rail in four pieces, each as long as its share. It is the legend of
 * the map and its filter as well.
 */
export function SeverityBar({ counts, selected, onToggle, className }: SeverityBarProps) {
  return (
    <div role="group" aria-label={ui.map.severityBar} className={cn("flex gap-1", className)}>
      {SEVERITIES.map((severity) => {
        const count = counts?.[severity];
        const pressed = selected.includes(severity);
        const off = selected.length > 0 && !pressed;
        return (
          <button
            key={severity}
            type="button"
            aria-pressed={pressed}
            onClick={() => onToggle(severity)}
            style={{ flexGrow: count ?? 1, flexBasis: 0 }}
            className="group min-w-[3.4rem] text-left md:min-w-28"
          >
            <span
              className={cn("block h-1.5", (off || !count) && "opacity-25")}
              style={{ background: markColor(severity) }}
            />
            <span
              className={cn(
                "flex min-h-10 flex-wrap items-center gap-x-1.5 px-0.5 py-1 md:px-1.5 group-hover:bg-accent md:flex-nowrap",
                pressed && "bg-accent font-semibold",
                off && "text-muted-foreground",
              )}
            >
              <SeverityMark mark={severity} size={14} />
              {count !== undefined && <span className="font-semibold tabular-nums">{count}</span>}{" "}
              <span className="text-sm max-md:basis-full md:text-base">{MARKS[severity].label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
