import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { reportWords } from "@/content/reports";
import { REPORT_PARTS, type ReportPart } from "@/features/reports/report-parts";
import { cn } from "@/lib/utils";

interface ReportFieldProps {
  part: ReportPart;
  value: string;
  /** Only after the first attempt to save. */
  error?: string | false;
  onChange: (value: string) => void;
}

/** One part of a report, to file it and to correct it. */
export function ReportField({ part, value, error, onChange }: ReportFieldProps) {
  const id = useId();
  const { label, maxLength, rows } = REPORT_PARTS[part];
  const field = {
    id,
    value,
    maxLength,
    "data-field": part,
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? `${id}-error` : undefined,
  };
  return (
    <div className={cn("space-y-1.5", part === "timeRequired" && "max-w-56")}>
      <Label htmlFor={id}>{label}</Label>
      {rows ? (
        <Textarea {...field} rows={rows} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Input
          {...field}
          placeholder={part === "timeRequired" ? reportWords.timePlaceholder : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {error && (
        <p id={`${id}-error`} className="font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}
