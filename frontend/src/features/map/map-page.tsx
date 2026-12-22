import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { PageHeader } from "@/components/page-header";
import { EmptyState, QueryState } from "@/components/query-state";
import { SeverityLabel } from "@/components/severity-mark";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { DefectDetailPanel } from "@/features/defects/defect-detail";
import { useDefect, useDefects } from "@/features/defects/queries";
import { DefectMap } from "@/features/map/defect-map";
import { FilterControls } from "@/features/map/filter-controls";
import { relativeTime } from "@/lib/dates";
import { EMPTY_FILTERS, byUrgency, defectStats, filterDefects, locationLabel } from "@/lib/defects";

export default function MapPage() {
  const defects = useDefects();
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const selectedId = params.get("defect");
  const selected = useDefect(selectedId);

  const items = defects.data?.items;
  const visible = useMemo(() => {
    if (!items) return [];
    const matches = filterDefects(items, filters);
    // Keep the selected defect on the map even if a filter would hide it.
    const hidden = items.filter((defect) => defect.id === selectedId && !matches.includes(defect));
    return [...matches, ...hidden].sort(byUrgency);
  }, [items, filters, selectedId]);

  const select = (id: string | null) => setParams(id ? { defect: id } : {}, { replace: true });

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
      <PageHeader
        title={ui.map.title}
        description={items && ui.map.openCount(defectStats(items).open)}
        actions={
          <Button asChild>
            <Link to="/inspect">{ui.inspect.title}</Link>
          </Button>
        }
      />
      <div className="grid flex-1 gap-4 xl:grid-cols-[1fr,24rem]">
        <div className="h-[24rem] xl:sticky xl:top-20 xl:h-[calc(100dvh-11rem)]">
          <DefectMap defects={visible} selectedId={selectedId} onSelect={select} />
        </div>
        <div className="min-w-0 space-y-6">
          {selectedId ? (
            <>
              {/* A link to a defect that is gone must not be a dead end. The panel has its own close button. */}
              {selected.state !== "ready" && (
                <Button variant="outline" size="sm" onClick={() => select(null)}>
                  {ui.common.back}
                </Button>
              )}
              <QueryState resource={selected} action="loadDefect">
                {(defect) => <DefectDetailPanel defect={defect} onClose={() => select(null)} />}
              </QueryState>
            </>
          ) : (
            <>
              <FilterControls filters={filters} onChange={setFilters} />
              <QueryState
                resource={defects}
                action="loadDefects"
                isEmpty={() => visible.length === 0}
                empty={<EmptyState>{items?.length ? ui.defects.noMatch : ui.map.empty}</EmptyState>}
              >
                {() => (
                  <ul aria-label={ui.map.listLabel} className="divide-y border-y">
                    {visible.map((defect) => (
                      <li key={defect.id}>
                        <button
                          type="button"
                          onClick={() => select(defect.id)}
                          className="flex w-full items-start justify-between gap-3 px-2 py-2.5 text-left hover:bg-accent"
                        >
                          <span className="min-w-0">
                            <span className="block font-semibold">{defect.displayName}</span>
                            <span className="block text-sm text-muted-foreground">
                              {locationLabel(defect.location)}, {relativeTime(defect.detectedAt)}
                            </span>
                          </span>
                          <SeverityLabel severity={defect.severity} className="text-sm" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </QueryState>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
