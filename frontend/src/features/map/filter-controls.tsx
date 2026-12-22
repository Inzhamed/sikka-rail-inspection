import { useId, type ReactNode } from "react";
import { useMeta } from "@/app/use-meta";
import { SeverityMark } from "@/components/severity-mark";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ui } from "@/content/ui";
import { EMPTY_FILTERS, hasFilters, type DefectFilters } from "@/lib/defects";
import { MARKS, SEVERITIES, STATUS, STATUSES } from "@/lib/severity";

interface FilterControlsProps {
  filters: DefectFilters;
  onChange: (filters: DefectFilters) => void;
}

const PERIODS = [7, 30, 90];
const ANY = "any";

const toggle = <T,>(values: T[], value: T): T[] =>
  values.includes(value) ? values.filter((other) => other !== value) : [...values, value];

export function FilterControls({ filters, onChange }: FilterControlsProps) {
  const { classes } = useMeta();
  const periodId = useId();

  return (
    <div className="space-y-4">
      <CheckboxGroup
        title={ui.severity.label}
        options={SEVERITIES.map((value) => ({
          value,
          label: (
            <span className="flex items-center gap-1.5">
              <SeverityMark mark={value} size={12} />
              {MARKS[value].label}
            </span>
          ),
        }))}
        selected={filters.severity}
        onToggle={(value) => onChange({ ...filters, severity: toggle(filters.severity, value) })}
      />
      <CheckboxGroup
        title={ui.defects.type}
        options={classes.filter((c) => c.severity).map((c) => ({ value: c.label, label: c.displayName }))}
        selected={filters.type}
        onToggle={(value) => onChange({ ...filters, type: toggle(filters.type, value) })}
      />
      <CheckboxGroup
        title={ui.status.label}
        options={STATUSES.map((value) => ({ value, label: STATUS[value].label }))}
        selected={filters.status}
        onToggle={(value) => onChange({ ...filters, status: toggle(filters.status, value) })}
      />
      <div className="space-y-2">
        <Label htmlFor={periodId}>{ui.defects.dateRange}</Label>
        <Select
          value={filters.days === null ? ANY : String(filters.days)}
          onValueChange={(value) => onChange({ ...filters, days: value === ANY ? null : Number(value) })}
        >
          <SelectTrigger id={periodId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{ui.defects.anyDate}</SelectItem>
            {PERIODS.map((days) => (
              <SelectItem key={days} value={String(days)}>
                {ui.defects.lastDays(days)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {hasFilters(filters) && (
        <Button variant="outline" size="sm" onClick={() => onChange(EMPTY_FILTERS)}>
          {ui.defects.clearFilters}
        </Button>
      )}
    </div>
  );
}

interface CheckboxGroupProps<T extends string> {
  title: string;
  options: { value: T; label: ReactNode }[];
  selected: T[];
  onToggle: (value: T) => void;
}

function CheckboxGroup<T extends string>({ title, options, selected, onToggle }: CheckboxGroupProps<T>) {
  const id = useId();
  if (!options.length) return null;
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">{title}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map(({ value, label }) => (
          <div key={value} className="flex items-center gap-2">
            <Checkbox
              id={`${id}-${value}`}
              checked={selected.includes(value)}
              onCheckedChange={() => onToggle(value)}
            />
            <Label htmlFor={`${id}-${value}`} className="font-normal">
              {label}
            </Label>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
