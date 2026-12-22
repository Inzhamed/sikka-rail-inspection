/**
 * The filters and the order of the defects page, kept in its address. Coming back from a defect, reloading or sending
 * the link to a colleague then shows the same list.
 */
import { ALL_DEFECTS, STATUS_OPTIONS, type ListFilters } from "@/features/defects/filters";
import type { DefectSummary, Severity } from "@/lib/api/types";
import { CITIES } from "@/lib/cities";
import { SEVERITIES, severityRank } from "@/lib/severity";

export type SortKey = "severity" | "date";
export interface Sorting {
  key: SortKey;
  descending: boolean;
}

const NEWEST_FIRST: Sorting = { key: "date", descending: true };

/** Reads an address. Anything unknown in it counts as "no filter". */
export function readParams(params: URLSearchParams): { filters: ListFilters; sorting: Sorting } {
  const one = <T extends string>(name: string, allowed: readonly T[]) =>
    allowed.find((value) => value === params.get(name)) ?? null;
  const severity = one<Severity>("severity", SEVERITIES);
  const type = params.get("type");
  const sort = params.get("sort");
  return {
    filters: {
      ...ALL_DEFECTS,
      search: params.get("q") ?? "",
      type: type ? [type] : [],
      severity: severity ? [severity] : [],
      status:
        one(
          "status",
          STATUS_OPTIONS.map(([status]) => status),
        ) ?? "all",
      city: one(
        "near",
        CITIES.map(({ name }) => name),
      ),
    },
    sorting:
      sort === "severity" || sort === "-severity" || sort === "date"
        ? { key: sort === "date" ? "date" : "severity", descending: sort.startsWith("-") }
        : NEWEST_FIRST,
  };
}

/** Writes only what differs from the full list, newest first. */
export function writeParams({ search, type, severity, status, city }: ListFilters, sorting: Sorting): URLSearchParams {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (type.length) params.set("type", type[0]);
  if (severity.length) params.set("severity", severity[0]);
  if (status !== "all") params.set("status", status);
  if (city) params.set("near", city);
  if (sorting.key !== "date" || !sorting.descending) {
    params.set("sort", `${sorting.descending ? "-" : ""}${sorting.key}`);
  }
  return params;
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
