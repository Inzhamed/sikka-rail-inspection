import type { ClassInfo, Defect, RepairStatus, Role, Severity, User } from "@/lib/types";

export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];
export const STATUSES: RepairStatus[] = ["pending", "scheduled", "in-progress", "resolved"];

export const SEVERITY_COLOR: Record<Severity, string> = {
  critical: "#dc2626",
  high: "#f97316",
  medium: "#eab308",
  low: "#3b82f6",
};
export const RESOLVED_COLOR = "#6b7280";

export const STATUS_LABEL: Record<RepairStatus, string> = {
  pending: "Pending",
  scheduled: "Scheduled",
  "in-progress": "In progress",
  resolved: "Resolved",
};

/** Next steps offered in the workflow, in order. */
export const NEXT_STATUSES: Record<RepairStatus, RepairStatus[]> = {
  pending: ["scheduled", "in-progress", "resolved"],
  scheduled: ["in-progress", "resolved"],
  "in-progress": ["resolved"],
  resolved: ["pending"],
};

export const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export const isOpen = (defect: Defect) => defect.status !== "resolved";

export function markerColor(defect: Defect): string {
  return defect.status === "resolved" ? RESOLVED_COLOR : SEVERITY_COLOR[defect.severity];
}

export function canEditDefect(user: User | null, defect: Defect): boolean {
  if (!user) return false;
  if (user.role === "demo") return defect.createdById === user.id;
  return true;
}

export const isStaff = (role: Role | undefined) => role === "admin" || role === "technician";

export interface DefectFilters {
  severity: Severity[];
  type: string[];
  status: RepairStatus[];
  days: number | null;
  search: string;
}

export const EMPTY_FILTERS: DefectFilters = { severity: [], type: [], status: [], days: null, search: "" };

export function filterDefects(defects: Defect[], filters: DefectFilters): Defect[] {
  const since = filters.days ? Date.now() - filters.days * 24 * 3600 * 1000 : null;
  const search = filters.search.trim().toLowerCase();
  return defects.filter((defect) => {
    if (filters.severity.length && !filters.severity.includes(defect.severity)) return false;
    if (filters.type.length && !filters.type.includes(defect.type)) return false;
    if (filters.status.length && !filters.status.includes(defect.status)) return false;
    if (since && new Date(defect.detectedAt).getTime() < since) return false;
    if (search) {
      const haystack = [
        defect.id,
        defect.displayName,
        defect.type,
        defect.location.trackId,
        defect.assignedTo ?? "",
        defect.description,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

export function defectStats(defects: Defect[]) {
  const open = defects.filter(isOpen);
  const monthAgo = Date.now() - 30 * 24 * 3600 * 1000;
  return {
    total: defects.length,
    open: open.length,
    urgent: open.filter((d) => d.severity === "critical" || d.severity === "high").length,
    critical: open.filter((d) => d.severity === "critical").length,
    inProgress: defects.filter((d) => d.status === "scheduled" || d.status === "in-progress").length,
    resolvedLast30Days: defects.filter(
      (d) => d.status === "resolved" && new Date(d.history.at(-1)?.changedAt ?? d.detectedAt).getTime() > monthAgo,
    ).length,
  };
}

export function locationLabel(defect: Defect): string {
  const { trackId, kmMarker } = defect.location;
  const parts = [trackId || "Unknown track"];
  if (kmMarker !== null && kmMarker !== undefined) parts.push(`km ${kmMarker.toFixed(1)}`);
  return parts.join(" · ");
}

export function classInfo(classes: ClassInfo[] | undefined, label: string): ClassInfo {
  return (
    classes?.find((c) => c.label === label) ?? {
      label,
      displayName: label,
      severity: null,
      color: "#3b82f6",
      description: "",
    }
  );
}

export function defectsToCsv(defects: Defect[]): string {
  const header = [
    "id",
    "type",
    "severity",
    "status",
    "confidence",
    "lat",
    "lng",
    "track",
    "km",
    "detected_at",
    "assigned_to",
    "source",
  ];
  const escape = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = defects.map((d) =>
    [
      d.id,
      d.type,
      d.severity,
      d.status,
      d.confidence.toFixed(3),
      d.location.lat,
      d.location.lng,
      d.location.trackId,
      d.location.kmMarker,
      d.detectedAt,
      d.assignedTo,
      d.source,
    ]
      .map(escape)
      .join(","),
  );
  return [header.join(","), ...rows].join("\n");
}
