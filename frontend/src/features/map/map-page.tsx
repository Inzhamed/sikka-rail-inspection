import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { ErrorBoundary } from "@/app/error-boundary";
import { NO_SIDE_PANEL, useMediaQuery } from "@/app/layout/use-media-query";
import { loadPart } from "@/app/load-chunk";
import { useSession } from "@/app/services";
import { PageHeader } from "@/components/page-header";
import { EmptyState, QueryState } from "@/components/query-state";
import { Button, ButtonLink } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { DefectDetailView } from "@/features/defects/defect-detail";
import { FilterPanel } from "@/features/defects/filter-panel";
import { FilterSelect } from "@/features/defects/filter-select";
import {
  OPEN_DEFECTS,
  STATUS_OPTIONS,
  applyFilters,
  countActive,
  originLabel,
  typeOptions,
  type ListFilters,
} from "@/features/defects/filters";
import { PERIODS, readFilters, writeFilters } from "@/features/defects/list-params";
import { useDefects } from "@/features/defects/queries";
import { DefectList } from "@/features/map/defect-list";
import { DefectMap } from "@/features/map/defect-map";
import { rowId } from "@/features/map/row-id";
import { SeverityBar } from "@/features/map/severity-bar";
import type { DefectSummary, Severity } from "@/lib/api/types";
import { byUrgency } from "@/lib/defects";
import { SEVERITIES } from "@/lib/severity";

const loadDrawer = () => import("@/features/map/detail-drawer");
const DetailDrawer = lazy(() => loadPart(loadDrawer));

type Order = "worst" | "newest";
const ORDERS: [Order, string][] = [
  ["worst", ui.map.worstFirst],
  ["newest", ui.map.newestFirst],
];

const countBySeverity = (defects: DefectSummary[]) =>
  Object.fromEntries(
    SEVERITIES.map((severity) => [severity, defects.filter((defect) => defect.severity === severity).length]),
  ) as Record<Severity, number>;

export default function MapPage() {
  const defects = useDefects();
  const { isDemo } = useSession();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params, OPEN_DEFECTS), [params]);
  const order: Order = params.get("sort") === "newest" ? "newest" : "worst";
  const [activeId, setActiveId] = useState<string | null>(null);
  const selectedId = params.get("defect");
  const inDrawer = useMediaQuery(NO_SIDE_PANEL);

  const items = defects.data?.items;
  // The bar shows what each severity would give, so its own choice does not count.
  const counts = useMemo(
    () => (items ? countBySeverity(applyFilters(items, { ...filters, severity: [] })) : null),
    [items, filters],
  );
  const matches = useMemo(() => {
    const found = applyFilters(items ?? [], filters);
    // The server sends the newest first.
    return order === "worst" ? found.sort(byUrgency) : found;
  }, [items, filters, order]);
  const onMap = useMemo(() => {
    // Keep the selected defect on the map even if a filter would hide it.
    const hidden = items?.filter((defect) => defect.id === selectedId && !matches.includes(defect)) ?? [];
    return [...matches, ...hidden];
  }, [items, matches, selectedId]);

  const select = useCallback(
    (id: string | null) => {
      setActiveId(null);
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (id) next.set("defect", id);
          else next.delete("defect");
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  const show = (changes: Partial<ListFilters>, nextOrder = order) => {
    const next = writeFilters({ ...filters, ...changes }, OPEN_DEFECTS);
    if (nextOrder !== "worst") next.set("sort", nextOrder);
    if (selectedId) next.set("defect", selectedId);
    setParams(next, { replace: true });
  };
  const clear = () => show(OPEN_DEFECTS);
  const originOf = useCallback((defect: DefectSummary) => originLabel(defect, isDemo), [isDemo]);
  const toggleSeverity = (severity: Severity) =>
    show({
      severity: filters.severity.includes(severity)
        ? filters.severity.filter((other) => other !== severity)
        : [...filters.severity, severity],
    });

  // A visitor who opens a link to a defect starts at the top of the page, everyone else at the detail they asked for.
  const openedWithDefect = useRef(useLocation().key === "default" ? selectedId : null);
  const takeFocus = selectedId !== openedWithDefect.current;
  useEffect(() => {
    if (takeFocus) openedWithDefect.current = null;
  }, [takeFocus]);

  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<string | null>(null);
  const closePanel = () => {
    returnTo.current = selectedId;
    select(null);
  };
  useEffect(() => {
    panel.current?.scrollTo?.(0, 0);
    // The list is on screen again, so its row can take the focus back.
    if (selectedId === null && returnTo.current) document.getElementById(rowId(returnTo.current))?.focus();
    returnTo.current = null;
  }, [selectedId]);

  const statusWord = STATUS_OPTIONS.find(([status]) => status === filters.status)?.[1] ?? ui.map.allStatuses;
  const showsDetail = selectedId !== null && !inDrawer;

  return (
    <div className="flex flex-1 flex-col lg:h-[calc(100dvh-3.5rem)] lg:min-h-[34rem] lg:flex-none">
      <PageHeader title={ui.map.title} />
      <FilterPanel
        className="border-b px-3 py-3 md:px-6"
        active={countActive({ ...filters, severity: [] }, OPEN_DEFECTS)}
        onClear={clear}
        lead={<SeverityBar counts={counts} selected={filters.severity} onToggle={toggleSeverity} />}
      >
        <FilterSelect
          label={ui.defects.type}
          anyLabel={ui.defects.anyType}
          value={filters.type[0] ?? null}
          options={typeOptions(items)}
          onChange={(type) => show({ type: type ? [type] : [] })}
          className="xl:w-36"
        />
        <FilterSelect
          label={ui.status.label}
          value={filters.status}
          options={[...STATUS_OPTIONS, ["all", ui.defects.openAndResolved]]}
          onChange={(status) => status && show({ status })}
          className="xl:w-40"
        />
        <FilterSelect
          label={ui.defects.dateRange}
          anyLabel={ui.defects.anyDate}
          value={filters.days === null ? null : String(filters.days)}
          options={PERIODS.map((days) => [days, ui.defects.lastDays(Number(days))])}
          onChange={(days) => show({ days: days ? Number(days) : null })}
          className="xl:w-36"
        />
      </FilterPanel>

      <div className="grid min-h-0 flex-1 max-lg:grid-rows-[auto,1fr] lg:grid-cols-[minmax(0,1fr),24rem]">
        <div className="h-64 md:h-[26rem] lg:h-auto">
          <DefectMap
            defects={onMap}
            selectedId={selectedId}
            activeId={activeId}
            onSelect={select}
            onHover={setActiveId}
          />
        </div>

        <div
          ref={panel}
          onKeyDown={(event) => {
            // Menus and dialogs opened from the panel use Escape for themselves first.
            const inDialog = (event.target as Element).closest("dialog, [role=dialog], [role=alertdialog]");
            if (event.key === "Escape" && showsDetail && !event.defaultPrevented && !inDialog) closePanel();
          }}
          className="min-w-0 border-t bg-card lg:overflow-y-auto lg:overscroll-contain lg:border-l lg:border-t-0"
        >
          {showsDetail && <DefectDetailView id={selectedId} onClose={closePanel} takeFocus={takeFocus} />}
          {/* Hidden, not removed: the list keeps its place while a defect is open. */}
          <div hidden={showsDetail}>
            <QueryState
              resource={defects}
              action="loadDefects"
              className="px-4 py-3 md:px-5"
              isEmpty={() => matches.length === 0}
              empty={
                items?.length ? (
                  <EmptyState
                    action={
                      <Button variant="outline" onClick={clear}>
                        {ui.defects.clearFilters}
                      </Button>
                    }
                  >
                    {ui.defects.noMatch}
                  </EmptyState>
                ) : (
                  <EmptyState action={<ButtonLink to="/inspect">{ui.inspect.action}</ButtonLink>}>
                    {ui.map.empty}
                  </EmptyState>
                )
              }
            >
              {({ items: all }) => (
                <>
                  <div className="flex items-center justify-between gap-3 border-b py-1.5 pl-4 pr-2">
                    <h2 className="font-semibold">
                      {ui.map.count(
                        matches.length,
                        applyFilters(all, { ...OPEN_DEFECTS, status: filters.status }).length,
                        statusWord,
                      )}
                    </h2>
                    <FilterSelect
                      label={ui.map.sort}
                      value={order}
                      options={ORDERS}
                      onChange={(next) => next && show({}, next)}
                      className="h-9 w-auto gap-2 border-0 px-2 text-sm md:h-9"
                    />
                  </div>
                  <DefectList
                    defects={matches}
                    activeId={activeId}
                    onSelect={select}
                    onHover={setActiveId}
                    originOf={originOf}
                  />
                </>
              )}
            </QueryState>
          </div>
        </div>
      </div>

      {inDrawer && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <DetailDrawer defectId={selectedId} onClose={() => select(null)} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
