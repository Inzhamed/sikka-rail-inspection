import { ui } from "@/content/ui";
import type { DefectLocation, DefectSummary, RepairStatus, Role, Severity } from "@/lib/api/types";
import { isWithinDays } from "@/lib/dates";
import { isOpen, severityRank } from "@/lib/severity";

export const isStaff = (role: Role | undefined): boolean => role === "admin" || role === "technician";

export interface DefectFilters {
  severity: Severity[];
  type: string[];
  status: RepairStatus[];
  /** Found in the last N days, or null for any time. */
  days: number | null;
  search: string;
}

export const EMPTY_FILTERS: DefectFilters = { severity: [], type: [], status: [], days: null, search: "" };

export const hasFilters = ({ severity, type, status, days, search }: DefectFilters): boolean =>
  severity.length + type.length + status.length > 0 || days !== null || search.trim() !== "";

/** Lower case without accents, so "setif" finds "Sétif". */
const searchable = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export function filterDefects<T extends DefectSummary>(defects: T[], filters: DefectFilters): T[] {
  const search = searchable(filters.search.trim());
  return defects.filter((defect) => {
    if (filters.severity.length && !filters.severity.includes(defect.severity)) return false;
    if (filters.type.length && !filters.type.includes(defect.type)) return false;
    if (filters.status.length && !filters.status.includes(defect.status)) return false;
    if (filters.days !== null && !isWithinDays(defect.detectedAt, filters.days)) return false;
    if (!search) return true;
    const text = [defect.id, defect.displayName, defect.type, defect.location.trackId, defect.assignedTo ?? ""];
    return searchable(text.join(" ")).includes(search);
  });
}

/** Open before resolved, then worst first, then newest first. */
export const byUrgency = (a: DefectSummary, b: DefectSummary): number =>
  Number(isOpen(b)) - Number(isOpen(a)) ||
  severityRank(b.severity) - severityRank(a.severity) ||
  b.detectedAt.localeCompare(a.detectedAt);

export function defectStats(defects: DefectSummary[]) {
  const open = defects.filter(isOpen);
  const count = (severity: Severity) => open.filter((defect) => defect.severity === severity).length;
  return {
    total: defects.length,
    open: open.length,
    openBySeverity: { critical: count("critical"), high: count("high"), medium: count("medium"), low: count("low") },
    planned: open.filter((defect) => defect.status !== "pending").length,
    resolvedLast30Days: defects.filter((defect) => defect.resolvedAt && isWithinDays(defect.resolvedAt, 30)).length,
  };
}

/** "DZ-04, km 280.1" */
export function locationLabel({ trackId, kmMarker }: DefectLocation): string {
  const track = trackId || ui.common.unknown;
  return kmMarker === null ? track : `${track}, ${ui.common.kilometre(Number(kmMarker.toFixed(1)))}`;
}

export const percent = (share: number): string => `${Math.round(share * 100)}%`;
