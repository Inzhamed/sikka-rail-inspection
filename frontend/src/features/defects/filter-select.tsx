import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const ANY = "any";

interface FilterSelectProps<T extends string> {
  label: string;
  /** Text of the choice that filters nothing. Leave out when there is no such choice. */
  anyLabel?: string;
  value: T | null;
  options: [value: T, label: string][];
  onChange: (value: T | null) => void;
  className?: string;
}

export function FilterSelect<T extends string>(props: FilterSelectProps<T>) {
  const { label, anyLabel, value, options, onChange, className } = props;
  return (
    <Select value={value ?? ANY} onValueChange={(next) => onChange(next === ANY ? null : (next as T))}>
      {/* A filter in use is easy to forget, so it looks different from one at rest. */}
      <SelectTrigger aria-label={label} className={cn(value && anyLabel && "bg-accent font-semibold", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {anyLabel && <SelectItem value={ANY}>{anyLabel}</SelectItem>}
        {options.map(([option, text]) => (
          <SelectItem key={option} value={option}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
