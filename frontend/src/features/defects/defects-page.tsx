import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { useMeta } from "@/app/use-meta";
import { PageHeader } from "@/components/page-header";
import { EmptyState, QueryState } from "@/components/query-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ui } from "@/content/ui";
import { DefectTable } from "@/features/defects/defect-table";
import { useDefects } from "@/features/defects/queries";
import { defectsToCsv, downloadCsv } from "@/lib/csv";
import { EMPTY_FILTERS, filterDefects } from "@/lib/defects";
import { MARKS, SEVERITIES, STATUS, STATUSES } from "@/lib/severity";

const ANY = "any";

export default function DefectsPage() {
  const defects = useDefects();
  const { classes } = useMeta();
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const items = defects.data?.items;
  const shown = useMemo(() => filterDefects(items ?? [], filters), [items, filters]);
  const single = (key: "severity" | "type" | "status") => (value: string) =>
    setFilters({ ...filters, [key]: value === ANY ? [] : [value] });

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PageHeader
        title={ui.defects.title}
        description={items && ui.defects.count(shown.length, items.length)}
        actions={
          <Button
            variant="outline"
            disabled={!shown.length}
            onClick={() =>
              downloadCsv(`sikka-defects-${new Date().toISOString().slice(0, 10)}.csv`, defectsToCsv(shown))
            }
          >
            <Download aria-hidden="true" />
            {ui.defects.exportCsv}
          </Button>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Input
          type="search"
          aria-label={ui.defects.search}
          placeholder={ui.defects.searchPlaceholder}
          value={filters.search}
          onChange={(event) => setFilters({ ...filters, search: event.target.value })}
        />
        <FilterSelect
          label={ui.defects.type}
          anyLabel={ui.defects.anyType}
          value={filters.type[0]}
          options={classes.filter((c) => c.severity).map((c) => [c.label, c.displayName])}
          onChange={single("type")}
        />
        <FilterSelect
          label={ui.severity.label}
          anyLabel={ui.defects.anySeverity}
          value={filters.severity[0]}
          options={SEVERITIES.map((severity) => [severity, MARKS[severity].label])}
          onChange={single("severity")}
        />
        <FilterSelect
          label={ui.status.label}
          anyLabel={ui.defects.anyStatus}
          value={filters.status[0]}
          options={STATUSES.map((status) => [status, STATUS[status].label])}
          onChange={single("status")}
        />
      </div>
      <QueryState
        resource={defects}
        action="loadDefects"
        isEmpty={() => shown.length === 0}
        empty={
          items?.length ? (
            <EmptyState
              action={
                <Button variant="outline" onClick={() => setFilters(EMPTY_FILTERS)}>
                  {ui.defects.clearFilters}
                </Button>
              }
            >
              {ui.defects.noMatch}
            </EmptyState>
          ) : (
            <EmptyState>{ui.defects.empty}</EmptyState>
          )
        }
      >
        {() => <DefectTable defects={shown} />}
      </QueryState>
    </div>
  );
}

interface FilterSelectProps {
  label: string;
  anyLabel: string;
  value: string | undefined;
  options: [value: string, label: string][];
  onChange: (value: string) => void;
}

function FilterSelect({ label, anyLabel, value, options, onChange }: FilterSelectProps) {
  return (
    <Select value={value ?? ANY} onValueChange={onChange}>
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>{anyLabel}</SelectItem>
        {options.map(([option, text]) => (
          <SelectItem key={option} value={option}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
