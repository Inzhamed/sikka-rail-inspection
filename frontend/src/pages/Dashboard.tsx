import { useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { ScanSearch } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { DashboardLayout } from "@/components/dashboard-layout";
import { DashboardStats } from "@/components/dashboard-stats";
import { DefectDetail } from "@/components/defect-detail";
import DefectMap from "@/components/defect-map";
import { FilterControls } from "@/components/filter-controls";
import { SeverityBadge } from "@/components/history/DefectBadges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useDefects } from "@/hooks/use-api";
import { errorMessage } from "@/lib/api";
import { EMPTY_FILTERS, filterDefects, locationLabel, markerColor } from "@/lib/defects";

export default function DashboardPage() {
  const { data: defects = [], isLoading, error } = useDefects();
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const selectedId = params.get("defect");
  const selected = defects.find((d) => d.id === selectedId) ?? null;
  const visible = useMemo(() => {
    const filtered = filterDefects(defects, filters);
    // Keep the selected defect on the map even if a filter would hide it.
    return selected && !filtered.includes(selected) ? [...filtered, selected] : filtered;
  }, [defects, filters, selected]);

  const select = (id: string | null) => setParams(id ? { defect: id } : {}, { replace: true });

  return (
    <DashboardLayout
      title="Dashboard"
      description="Defects detected across the network and their repair status"
      actions={
        <Button size="sm" asChild className="hidden sm:inline-flex">
          <Link to="/detect">
            <ScanSearch className="mr-2 h-4 w-4" />
            New detection
          </Link>
        </Button>
      }
    >
      <div className="space-y-4 p-4 md:p-6">
        {error && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {errorMessage(error, "Could not load defects")}
          </div>
        )}
        <DashboardStats defects={defects} isLoading={isLoading} />

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr,380px]">
          <div className="h-[420px] overflow-hidden rounded-lg border bg-card shadow-sm md:h-[560px] xl:h-[calc(100vh-230px)] xl:min-h-[520px]">
            <DefectMap defects={visible} selectedId={selectedId} onSelect={(d) => select(d.id)} />
          </div>

          <div className="xl:h-[calc(100vh-230px)] xl:min-h-[520px]">
            {selected ? (
              <DefectDetail defect={selected} onClose={() => select(null)} />
            ) : (
              <div className="flex h-full flex-col gap-4">
                <FilterControls filters={filters} onChange={setFilters} shown={visible.length} total={defects.length} />
                <Card className="flex min-h-0 flex-1 flex-col">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Latest detections</CardTitle>
                  </CardHeader>
                  <CardContent className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-2">
                    {visible.slice(0, 15).map((defect) => (
                      <button
                        key={defect.id}
                        type="button"
                        onClick={() => select(defect.id)}
                        className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted/60"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: markerColor(defect) }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{defect.displayName}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {locationLabel(defect)} ·{" "}
                            {formatDistanceToNow(new Date(defect.detectedAt), { addSuffix: true })}
                          </span>
                        </span>
                        <SeverityBadge severity={defect.severity} />
                      </button>
                    ))}
                    {!isLoading && visible.length === 0 && (
                      <p className="p-4 text-center text-sm text-muted-foreground">No defects match these filters.</p>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
