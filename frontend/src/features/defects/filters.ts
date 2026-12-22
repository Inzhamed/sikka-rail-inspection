import { ui } from "@/content/ui";
import type { DefectSummary, RepairStatus } from "@/lib/api/types";
import { nearestCity, placeName } from "@/lib/cities";
import { EMPTY_FILTERS, filterDefects, type DefectFilters } from "@/lib/defects";
import { STATUS, STATUSES, isOpen } from "@/lib/severity";

/** One status, everything that still needs work, or everything. */
export type StatusChoice = RepairStatus | "open" | "all";

export interface ListFilters extends Omit<DefectFilters, "status"> {
  status: StatusChoice;
  /** Name of the nearest city, or null for anywhere. */
  city: string | null;
}

export const ALL_DEFECTS: ListFilters = { ...EMPTY_FILTERS, status: "all", city: null };
/** The map is for planning, so repairs that are done stay out of the way until asked for. */
export const OPEN_DEFECTS: ListFilters = { ...ALL_DEFECTS, status: "open" };

export const STATUS_OPTIONS: [StatusChoice, string][] = [
  ["open", ui.defects.open],
  ...STATUSES.map((status): [StatusChoice, string] => [status, STATUS[status].label]),
];

/** The kinds of finding in a list, by name. From the records themselves, so the filter works without the server. */
export function typeOptions(defects: DefectSummary[] = []): [type: string, name: string][] {
  return [...new Map(defects.map(({ type, displayName }) => [type, displayName]))].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
}

export function applyFilters<T extends DefectSummary>(defects: T[], filters: ListFilters): T[] {
  const { status, city, search, ...rest } = filters;
  const inPlace = defects.filter(
    (defect) =>
      (status === "all" || (status === "open" ? isOpen(defect) : defect.status === status)) &&
      (city === null || nearestCity(defect.location).city.name === city),
  );
  const matches = filterDefects(inPlace, { ...EMPTY_FILTERS, ...rest });
  if (!search.trim()) return matches;
  // The place is worked out here, not stored, so the general search does not know it.
  const found = new Set(filterDefects(matches, { ...EMPTY_FILTERS, search }));
  const query = plain(search.trim());
  return matches.filter((defect) => found.has(defect) || plain(placeName(defect.location)).includes(query));
}

/**
 * What sets a record apart from the others in a list: for demo visitors the ones they saved, for staff the samples,
 * which nobody should send a team to.
 */
export function originLabel(defect: DefectSummary, isDemo: boolean): string | null {
  const isSample = defect.source === "seed";
  if (isDemo) return isSample ? null : ui.defects.yours;
  return isSample ? ui.common.sampleRecord : null;
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** How many filters differ from where the page starts. The search has its own field, so it does not count. */
export const countActive = (filters: ListFilters, start: ListFilters): number =>
  [
    filters.severity.length > 0,
    filters.type.length > 0,
    filters.status !== start.status,
    filters.days !== null,
    filters.city !== null,
  ].filter(Boolean).length;
