import { Download } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { PHONE, useMediaQuery } from "@/app/layout/use-media-query";
import { useSession } from "@/app/services";
import { PageHeader } from "@/components/page-header";
import { EmptyState, QueryState } from "@/components/query-state";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ui } from "@/content/ui";
import { DefectRows, DefectTable } from "@/features/defects/defect-table";
import { FilterPanel } from "@/features/defects/filter-panel";
import { FilterSelect } from "@/features/defects/filter-select";
import {
  ALL_DEFECTS,
  STATUS_OPTIONS,
  applyFilters,
  countActive,
  originLabel,
  typeOptions,
  type ListFilters,
} from "@/features/defects/filters";
import {
  readFilters,
  readSorting,
  sortDefects,
  writeFilters,
  writeSorting,
  type SortKey,
  type Sorting,
} from "@/features/defects/list-params";
import { useDefects } from "@/features/defects/queries";
import type { DefectSummary } from "@/lib/api/types";
import { nearestCity } from "@/lib/cities";
import { defectsToCsv, downloadCsv } from "@/lib/csv";
import { MARKS, SEVERITIES } from "@/lib/severity";

export default function DefectsPage() {
  const defects = useDefects();
  const { isDemo } = useSession();
  const isPhone = useMediaQuery(PHONE);
  const [params, setParams] = useSearchParams();
  const sorting = useMemo(() => readSorting(params), [params]);
  const stored = useMemo(() => {
    const read = readFilters(params, ALL_DEFECTS);
    // The table has a menu for one severity and none for the date.
    return { ...read, severity: read.severity.slice(0, 1), days: null };
  }, [params]);
  // The address follows a moment later, which would make a field that reads it lose letters.
  const [search, setSearch] = useState(stored.search);
  const filters = useMemo(() => ({ ...stored, search }), [stored, search]);

  const items = defects.data?.items;
  const shown = useMemo(() => sortDefects(applyFilters(items ?? [], filters), sorting), [items, filters, sorting]);
  const cities = useMemo(
    () => [...new Set(items?.map(({ location }) => nearestCity(location).city.name))].sort(),
    [items],
  );

  const show = (next: ListFilters, order: Sorting = sorting) => {
    setSearch(next.search);
    const address = writeFilters(next, ALL_DEFECTS);
    writeSorting(address, order);
    setParams(address, { replace: true });
  };
  const change = (changes: Partial<ListFilters>) => show({ ...filters, ...changes });
  // A new column starts with what matters most: the worst, or the newest.
  const sortBy = (key: SortKey) => show(filters, { key, descending: sorting.key === key ? !sorting.descending : true });
  const originOf = useCallback((defect: DefectSummary) => originLabel(defect, isDemo), [isDemo]);

  const exportCsv = () => {
    downloadCsv(`sikka-defects-${new Date().toISOString().slice(0, 10)}.csv`, defectsToCsv(shown));
    toast(ui.toast.csvExported);
  };

  return (
    <>
      <PageHeader title={ui.defects.title} />
      <FilterPanel
        className="px-4 pt-3 md:px-6 md:pt-4"
        active={countActive(filters, ALL_DEFECTS)}
        onClear={() => show(ALL_DEFECTS)}
        lead={
          <Input
            type="search"
            aria-label={ui.defects.search}
            placeholder={ui.defects.searchPlaceholder}
            value={filters.search}
            onChange={(event) => change({ search: event.target.value })}
          />
        }
      >
        <FilterSelect
          label={ui.defects.type}
          anyLabel={ui.defects.anyType}
          value={filters.type[0] ?? null}
          options={typeOptions(items)}
          onChange={(type) => change({ type: type ? [type] : [] })}
          className="xl:w-36"
        />
        <FilterSelect
          label={ui.severity.label}
          anyLabel={ui.defects.anySeverity}
          value={filters.severity[0] ?? null}
          options={SEVERITIES.map((severity) => [severity, MARKS[severity].label])}
          onChange={(severity) => change({ severity: severity ? [severity] : [] })}
          className="xl:w-36"
        />
        <FilterSelect
          label={ui.status.label}
          anyLabel={ui.defects.anyStatus}
          value={filters.status === "all" ? null : filters.status}
          options={STATUS_OPTIONS}
          onChange={(status) => change({ status: status ?? "all" })}
          className="xl:w-36"
        />
        <FilterSelect
          label={ui.defects.near}
          anyLabel={ui.defects.anyPlace}
          value={filters.city}
          options={cities.map((city) => [city, ui.defects.nearCity(city)])}
          onChange={(city) => change({ city })}
          className="xl:w-44"
        />
      </FilterPanel>

      <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 md:px-6">
        <p role="status" className="text-muted-foreground">
          {items && ui.defects.count(shown.length, items.length)}
        </p>
        <Button variant="outline" size="sm" disabled={!shown.length} onClick={exportCsv}>
          <Download aria-hidden="true" />
          {ui.defects.exportCsv}
        </Button>
      </div>

      <QueryState
        resource={defects}
        action="loadDefects"
        className="px-4 pb-6 md:px-6"
        isEmpty={() => shown.length === 0}
        empty={
          items?.length ? (
            <EmptyState
              action={
                <Button variant="outline" onClick={() => show(ALL_DEFECTS)}>
                  {ui.defects.clearFilters}
                </Button>
              }
            >
              {ui.defects.noMatch}
            </EmptyState>
          ) : (
            <EmptyState action={<ButtonLink to="/inspect">{ui.inspect.action}</ButtonLink>}>
              {ui.defects.empty}
            </EmptyState>
          )
        }
      >
        {() =>
          isPhone ? (
            <DefectRows defects={shown} originOf={originOf} />
          ) : (
            <DefectTable defects={shown} sorting={sorting} onSort={sortBy} originOf={originOf} />
          )
        }
      </QueryState>
    </>
  );
}
