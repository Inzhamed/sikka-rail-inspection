import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMeta } from "@/hooks/use-api";
import { EMPTY_FILTERS, SEVERITIES, STATUSES, STATUS_LABEL, capitalize, type DefectFilters } from "@/lib/defects";

interface FilterControlsProps {
  filters: DefectFilters;
  onChange: (filters: DefectFilters) => void;
  shown: number;
  total: number;
}

function toggle<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
}

const PERIODS = [
  { value: "all", label: "Any time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

export function FilterControls({ filters, onChange, shown, total }: FilterControlsProps) {
  const { data: meta } = useMeta();
  const defectClasses = (meta?.classes ?? []).filter((c) => c.severity !== null);
  const active = filters.severity.length + filters.type.length + filters.status.length + (filters.days ? 1 : 0) > 0;

  const group = <T extends string>(
    title: string,
    options: { value: T; label: string }[],
    selected: T[],
    key: "severity" | "type" | "status",
  ) => (
    <div className="space-y-2">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => (
          <div key={option.value} className="flex items-center gap-2">
            <Checkbox
              id={`${key}-${option.value}`}
              checked={selected.includes(option.value)}
              onCheckedChange={() => onChange({ ...filters, [key]: toggle(selected, option.value) })}
            />
            <Label htmlFor={`${key}-${option.value}`} className="cursor-pointer text-sm font-normal">
              {option.label}
            </Label>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <div>
          <CardTitle className="text-base">Filters</CardTitle>
          <p className="text-xs text-muted-foreground">
            Showing {shown} of {total}
          </p>
        </div>
        {active && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8"
            onClick={() => onChange({ ...EMPTY_FILTERS, search: filters.search })}
          >
            <RotateCcw className="mr-1 h-3.5 w-3.5" />
            Reset
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {group(
          "Severity",
          SEVERITIES.map((s) => ({ value: s, label: capitalize(s) })),
          filters.severity,
          "severity",
        )}
        {group(
          "Type",
          defectClasses.map((c) => ({ value: c.label, label: c.displayName })),
          filters.type,
          "type",
        )}
        {group(
          "Status",
          STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
          filters.status,
          "status",
        )}
        <div className="space-y-2">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Detected</div>
          <Select
            value={filters.days ? String(filters.days) : "all"}
            onValueChange={(value) => onChange({ ...filters, days: value === "all" ? null : Number(value) })}
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}
