import type { DefectDetail, DefectSummary, RepairStatus, Role, Severity } from "@/lib/api/types";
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

/**
 * The findings of a defect's photo, and which of them the defect is about. That one is drawn with the severity of the
 * defect: people can change it, and the photo must not go on showing what the model thought.
 */
export function photoFindings({ detections, type, confidence, severity, foundBy }: DefectDetail) {
  // The model has no box for damage it missed. The one of a healthy rail covers the photo and marks nothing.
  if (foundBy === "person") return { focus: 0, detections: detections.filter(({ kind }) => kind !== "healthy") };
  const exact = detections.findIndex((found) => found.label === type && found.confidence === confidence);
  const focus = Math.max(exact === -1 ? detections.findIndex((found) => found.label === type) : exact, 0);
  return { focus, detections: detections.map((found, index) => (index === focus ? { ...found, severity } : found)) };
}

export const percent = (share: number): string => `${Math.round(share * 100)}%`;
