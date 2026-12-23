/**
 * The only definition of severity and repair status: words, order, colour token, shape and allowed steps.
 *
 * Warm colours mean "someone has to repair this". `low` is used for joints, which are not damage, so it is cool
 * blue and reads "Monitor". Shape repeats what colour says, so nobody depends on telling the colours apart.
 */
import { ui } from "@/content/ui";
import type { DefectSummary, RepairStatus, Severity } from "@/lib/api/types";

/** What a mark can show: the severity of an open defect, a tick once it is resolved, a cross for a false alarm. */
export type MarkKey = Severity | "resolved" | "false-alarm";

export interface Glyph {
  /** Path data in a 24 x 24 box. */
  d: string;
  drawn: "fill" | "stroke";
}

interface MarkInfo {
  label: string;
  /** CSS variable (RGB channels) in styles/tokens.css, different in light and dark. */
  token: `--severity-${Severity | "resolved"}`;
  glyph: Glyph;
}

export const MARKS: Record<MarkKey, MarkInfo> = {
  critical: {
    label: ui.severity.critical,
    token: "--severity-critical",
    glyph: { d: "M12 1.5 22.5 12 12 22.5 1.5 12Z", drawn: "fill" },
  },
  high: {
    label: ui.severity.high,
    token: "--severity-high",
    glyph: { d: "M12 2.5 22.5 21H1.5Z", drawn: "fill" },
  },
  medium: {
    label: ui.severity.medium,
    token: "--severity-medium",
    glyph: { d: "M3.5 3.5H20.5V20.5H3.5Z", drawn: "fill" },
  },
  low: {
    label: ui.severity.low,
    token: "--severity-low",
    glyph: { d: "M12 4A8 8 0 1 1 12 20A8 8 0 1 1 12 4Z", drawn: "stroke" },
  },
  resolved: {
    label: ui.status.resolved,
    token: "--severity-resolved",
    glyph: { d: "M3.5 12.5 9.5 18.5 20.5 6", drawn: "stroke" },
  },
  "false-alarm": {
    label: ui.status["false-alarm"],
    token: "--severity-resolved",
    glyph: { d: "M5 5 19 19M19 5 5 19", drawn: "stroke" },
  },
};

/** Worst first. */
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];

/** Higher is worse, for sorting. */
export const severityRank = (severity: Severity): number => SEVERITIES.length - SEVERITIES.indexOf(severity);

export const severityLabel = (severity: Severity): string => MARKS[severity].label;

export const markColor = (mark: MarkKey): string => `rgb(var(${MARKS[mark].token}))`;

const GLYPH_STROKE = 3.5;

/** SVG attributes for a glyph: the coloured shape, and an ink line around it that keeps it readable on a map. */
export function glyphLayers(mark: MarkKey, size: number, outlined: boolean) {
  const { d, drawn } = MARKS[mark].glyph;
  // The line is 1.5 px on screen whatever the size of the glyph. Half of a stroke is hidden under the shape.
  const outline = 2 * 1.5 * (24 / size);
  const stroked = drawn === "stroke";
  return [
    outlined && {
      d,
      fill: mark === "low" ? "rgb(var(--card))" : "none",
      stroke: "rgb(var(--foreground))",
      strokeWidth: stroked ? GLYPH_STROKE + outline : outline,
    },
    {
      d,
      fill: stroked ? "none" : markColor(mark),
      stroke: stroked ? markColor(mark) : "none",
      strokeWidth: stroked ? GLYPH_STROKE : 0,
    },
  ].filter((layer) => layer !== false);
}

/** The same glyph as an SVG string, for Leaflet's divIcon. Decorative: name the marker with its `title` or `alt`. */
export function severityMarkSvg(mark: MarkKey, { size = 20, outlined = true } = {}): string {
  const paths = glyphLayers(mark, size, outlined).map(
    ({ d, fill, stroke, strokeWidth }) =>
      `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`,
  );
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" overflow="visible" aria-hidden="true">${paths.join("")}</svg>`;
}

/** Colours of a label drawn on a photo. The same in both themes, because photos do not change. */
export function photoTag(severity: Severity | null): { background: string; color: string } {
  return {
    background: `rgb(var(--photo-${severity ?? "healthy"}))`,
    color: severity === "medium" ? "rgb(var(--photo-ink))" : "#fff",
  };
}

interface StatusInfo {
  label: string;
  /** How many of the three segments of a StatusTrack are filled. Null when there is nothing to repair. */
  segments: 0 | 1 | 2 | 3 | null;
  /** Steps the server accepts from here, in the order to offer them. */
  next: RepairStatus[];
}

export const STATUS: Record<RepairStatus, StatusInfo> = {
  pending: { label: ui.status.pending, segments: 0, next: ["scheduled", "in-progress", "resolved", "false-alarm"] },
  scheduled: { label: ui.status.scheduled, segments: 1, next: ["in-progress", "resolved", "pending", "false-alarm"] },
  "in-progress": { label: ui.status["in-progress"], segments: 2, next: ["resolved", "scheduled", "false-alarm"] },
  resolved: { label: ui.status.resolved, segments: 3, next: ["pending"] },
  "false-alarm": { label: ui.status["false-alarm"], segments: null, next: ["pending"] },
};

/** The way of a repair, in order. */
export const REPAIR_STEPS: RepairStatus[] = ["pending", "scheduled", "in-progress", "resolved"];
export const STATUSES: RepairStatus[] = [...REPAIR_STEPS, "false-alarm"];

export const isOpen = (defect: Pick<DefectSummary, "status">): boolean =>
  defect.status !== "resolved" && defect.status !== "false-alarm";

export const markFor = ({ status, severity }: Pick<DefectSummary, "status" | "severity">): MarkKey =>
  status === "resolved" || status === "false-alarm" ? status : severity;
