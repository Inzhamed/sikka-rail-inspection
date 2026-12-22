import type { Severity } from "@/lib/api/types";
import { MARKS, glyphLayers, type MarkKey } from "@/lib/severity";
import { cn } from "@/lib/utils";

interface SeverityMarkProps {
  mark: MarkKey;
  size?: number;
  /** Ink line around the shape, for maps and photos. */
  outlined?: boolean;
  /** Name for screen readers. Leave out when the word is written next to the mark. */
  label?: string;
  className?: string;
}

/** Diamond, triangle, square, ring or tick. For Leaflet use severityMarkSvg() from lib/severity, same drawing. */
export function SeverityMark({ mark, size = 16, outlined = false, label, className }: SeverityMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      overflow="visible"
      className={cn("shrink-0", className)}
      data-mark={mark}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {glyphLayers(mark, size, outlined).map((layer, index) => (
        <path key={index} strokeLinejoin="round" {...layer} />
      ))}
    </svg>
  );
}

/** Mark and word: how severity is written everywhere outside the map. */
export function SeverityLabel({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <SeverityMark mark={severity} size={14} />
      {MARKS[severity].label}
    </span>
  );
}
