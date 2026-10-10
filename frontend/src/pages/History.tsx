import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DashboardLayout } from "@/components/dashboard-layout";
import { DefectTable } from "@/components/history/DefectTable";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useDefects, useMeta } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import {
  EMPTY_FILTERS,
  SEVERITIES,
  STATUSES,
  STATUS_LABEL,
  canEditDefect,
  capitalize,
  defectsToCsv,
  filterDefects,
  isOpen,
} from "@/lib/defects";
import type { Defect } from "@/lib/types";

const ALL = "all";

export default function HistoryPage() {
  const { data: defects = [], isLoading } = useDefects();
  const { data: meta } = useMeta();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const filtered = useMemo(() => filterDefects(defects, filters), [defects, filters]);

  const single = <K extends "severity" | "type" | "status">(key: K, value: string) =>
    setFilters({ ...filters, [key]: value === ALL ? [] : [value] });

  const exportCsv = () => {
    const blob = new Blob([defectsToCsv(filtered)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `rail-defects-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <DashboardLayout
      title="Defect history"
      description="Every recorded defect, newest first"
      actions={
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
          <Download className="mr-2 h-4 w-4" />
          Export CSV
        </Button>
      }
    >
      <div className="space-y-4 p-4 md:p-6">
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
            <div className="relative md:w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search track, team, type…"
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                className="pl-8"
              />
            </div>
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
              <Select value={filters.type[0] ?? ALL} onValueChange={(v) => single("type", v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All types</SelectItem>
                  {(meta?.classes ?? [])
                    .filter((c) => c.severity)
                    .map((c) => (
                      <SelectItem key={c.label} value={c.label}>
                        {c.displayName}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Select value={filters.severity[0] ?? ALL} onValueChange={(v) => single("severity", v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All severities</SelectItem>
                  {SEVERITIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {capitalize(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filters.status[0] ?? ALL} onValueChange={(v) => single("status", v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All statuses</SelectItem>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="whitespace-nowrap text-sm text-muted-foreground">
              {filtered.length} of {defects.length}
            </div>
          </CardContent>
        </Card>

        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : (
          <DefectTable
            defects={filtered}
            onViewMap={(d) => navigate(`/dashboard?defect=${d.id}`)}
            onCreateReport={(d) => navigate(`/reports?defect=${d.id}`)}
            canReport={(d: Defect) => isOpen(d) && canEditDefect(user, d)}
          />
        )}
      </div>
    </DashboardLayout>
  );
}
