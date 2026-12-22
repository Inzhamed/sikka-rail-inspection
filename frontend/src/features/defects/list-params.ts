/**
 * The filters and the order of a list, kept in the address of its page. Coming back from a defect, reloading or
 * sending the link to a colleague then shows the same list.
 */
import { STATUS_OPTIONS, type ListFilters } from "@/features/defects/filters";
import type { DefectSummary, Severity } from "@/lib/api/types";
import { CITIES } from "@/lib/cities";
import { SEVERITIES, severityRank } from "@/lib/severity";

/** Choices for "found in the last ... days". */
export const PERIODS = ["7", "30", "90"];

const STATUS_CHOICES = [...STATUS_OPTIONS.map(([status]) => status), "all" as const];
const CITY_NAMES = CITIES.map(({ name }) => name);

/** Reads an address. What it does not say, or says wrongly, is as in `start`. */
export function readFilters(params: URLSearchParams, start: ListFilters): ListFilters {
  const one = <T extends string>(name: string, allowed: readonly T[]) =>
    allowed.find((value) => value === params.get(name));
  const type = params.get("type");
  const severity = params.get("severity")?.split(",") as Severity[] | undefined;
  return {
    search: params.get("q") ?? start.search,
    type: type ? [type] : start.type,
    severity: severity ? SEVERITIES.filter((value) => severity.includes(value)) : start.severity,
    status: one("status", STATUS_CHOICES) ?? start.status,
    days: Number(one("days", PERIODS)) || start.days,
    city: one("near", CITY_NAMES) ?? start.city,
  };
}

/** Writes only what differs from `start`, so an address without filters stays short. */
export function writeFilters(filters: ListFilters, start: ListFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search) params.set("q", filters.search);
  if (filters.type.length) params.set("type", filters.type[0]);
  if (filters.severity.length) params.set("severity", filters.severity.join(","));
  if (filters.status !== start.status) params.set("status", filters.status);
  if (filters.days) params.set("days", String(filters.days));
  if (filters.city) params.set("near", filters.city);
  return params;
}

export type SortKey = "severity" | "date";
export interface Sorting {
  key: SortKey;
  descending: boolean;
}

export function readSorting(params: URLSearchParams): Sorting {
  const sort = params.get("sort");
  return {
    key: sort?.endsWith("severity") ? "severity" : "date",
    // Newest first, unless the address says otherwise.
    descending: sort !== "date" && sort !== "severity",
  };
}

export function writeSorting(params: URLSearchParams, { key, descending }: Sorting): void {
  if (key !== "date" || !descending) params.set("sort", `${descending ? "-" : ""}${key}`);
}

/** "Descending" severity is worst first. Equal severities keep the newest on top either way. */
export function sortDefects(defects: DefectSummary[], { key, descending }: Sorting): DefectSummary[] {
  const direction = descending ? -1 : 1;
  const byDate = (a: DefectSummary, b: DefectSummary) => a.detectedAt.localeCompare(b.detectedAt);
  return [...defects].sort((a, b) =>
    key === "date"
      ? direction * byDate(a, b)
      : direction * (severityRank(a.severity) - severityRank(b.severity)) || byDate(b, a),
  );
}
