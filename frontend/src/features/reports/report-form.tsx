import { ChevronDown } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { useSession } from "@/app/services";
import { ErrorNotice } from "@/components/error-notice";
import { SeverityLabel } from "@/components/severity-mark";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ui } from "@/content/ui";
import { Thumbnail } from "@/features/defects/defect-row";
import { useCreateReport } from "@/features/reports/queries";
import type { DefectSummary } from "@/lib/api/types";
import { lineName, placeName } from "@/lib/cities";
import { cn } from "@/lib/utils";
import { wordsFor } from "@/lib/words";

const BLANK = { action: "", materials: "", description: "", timeRequired: "", markResolved: true };

type Missing = "defect" | "title" | "technician";

/** Three fields say what was repaired. The rest is folded away with sensible values in it. */
export function ReportForm({ defects }: { defects: DefectSummary[] }) {
  const { user } = useSession();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const create = useCreateReport();
  // The defect lives in the address (?defect=...), so other pages can link here.
  const [params, setParams] = useSearchParams();
  const defect = defects.find((item) => item.id === params.get("defect"));
  const [values, setValues] = useState(BLANK);
  const [technician, setTechnician] = useState(user?.name ?? "");
  const [showMore, setShowMore] = useState(false);
  const [checked, setChecked] = useState(false);
  // Null until someone types. An emptied title is "", so it stays empty and is not filled in again.
  const [typedTitle, setTypedTitle] = useState<string | null>(null);
  const words = defect && wordsFor(defect.kind);
  const title =
    typedTitle ??
    (defect && words
      ? words.reports.defaultTitle(defect.displayName, lineName(defect.location) || placeName(defect.location))
      : "");

  const problems: Record<Missing, string | false> = {
    defect: !defect && ui.reports.chooseDefectFirst,
    title: defect !== undefined && !title.trim() && ui.reports.titleMissing,
    technician: !technician.trim() && ui.reports.technicianMissing,
  };

  const choose = (defectId: string) => {
    setTypedTitle(null);
    setParams({ defect: defectId }, { replace: true });
  };

  const submit = () => {
    const first = (Object.keys(problems) as Missing[]).find((name) => problems[name]);
    if (first) {
      setChecked(true);
      if (first === "technician") setShowMore(true);
      // After the field has been unfolded.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(`[data-field=${first}]`)?.focus());
      return;
    }
    create.mutate(
      { ...values, defectId: defect!.id, title: title.trim(), technician: technician.trim() },
      {
        onSuccess: () => {
          toast(values.markResolved ? words!.toast.reportFiledAndResolved : ui.toast.reportFiled);
          setValues(BLANK);
          setTypedTitle(null);
          setChecked(false);
          setParams({}, { replace: true });
        },
      },
    );
  };

  /** Ties a field to its error, which is only shown after the first attempt to file. */
  const check = (name: Missing) => ({
    "data-field": name,
    "aria-invalid": checked && Boolean(problems[name]),
    "aria-describedby": checked && problems[name] ? `${id}-${name}-error` : undefined,
  });
  const error = (name: Missing) =>
    checked &&
    problems[name] && (
      <p id={`${id}-${name}-error`} className="font-semibold">
        {problems[name]}
      </p>
    );

  const area = (key: "action" | "materials" | "description", label: string, maxLength: number, rows: number) => (
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <Textarea
        id={`${id}-${key}`}
        value={values[key]}
        maxLength={maxLength}
        rows={rows}
        onChange={(event) => setValues({ ...values, [key]: event.target.value })}
      />
    </div>
  );

  return (
    <form
      ref={form}
      noValidate
      className="max-w-xl space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-defect`}>{ui.reports.defect}</Label>
        <Select value={defect?.id ?? ""} onValueChange={choose}>
          <SelectTrigger
            id={`${id}-defect`}
            className="h-auto min-h-[4.5rem] py-2 text-left md:h-auto [&>span]:line-clamp-none"
            {...check("defect")}
          >
            <SelectValue placeholder={ui.reports.chooseDefect}>
              {defect && <DefectOption defect={defect} />}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="max-w-[calc(100vw-2rem)]">
            {defects.map((item) => (
              <SelectItem
                key={item.id}
                value={item.id}
                textValue={`${item.displayName} ${placeName(item.location)}`}
                className="py-1.5"
              >
                <DefectOption defect={item} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {error("defect")}
      </div>

      {defect && (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-title`}>{ui.reports.reportTitle}</Label>
          <Input
            id={`${id}-title`}
            value={title}
            maxLength={120}
            onChange={(event) => setTypedTitle(event.target.value)}
            {...check("title")}
          />
          {error("title")}
        </div>
      )}

      {area("action", ui.reports.workDone, 2000, 4)}

      <div className="max-w-56 space-y-1.5">
        <Label htmlFor={`${id}-time`}>{ui.reports.timeSpent}</Label>
        <Input
          id={`${id}-time`}
          value={values.timeRequired}
          maxLength={80}
          placeholder={ui.reports.timePlaceholder}
          onChange={(event) => setValues({ ...values, timeRequired: event.target.value })}
        />
      </div>

      <div>
        <button
          type="button"
          aria-expanded={showMore}
          aria-controls={`${id}-more`}
          onClick={() => setShowMore(!showMore)}
          className="-mx-2 flex min-h-11 items-center gap-1.5 rounded px-2 font-semibold text-link hover:bg-accent md:min-h-10"
        >
          <ChevronDown
            className={cn("size-4 transition-transform duration-150", showMore && "rotate-180")}
            aria-hidden="true"
          />
          {showMore ? ui.common.less : ui.common.more}
        </button>
        <div id={`${id}-more`} hidden={!showMore} className="mt-3 space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-technician`}>{ui.reports.technician}</Label>
            <Input
              id={`${id}-technician`}
              value={technician}
              maxLength={80}
              onChange={(event) => setTechnician(event.target.value)}
              {...check("technician")}
            />
            {error("technician")}
          </div>
          {area("materials", ui.reports.materials, 2000, 2)}
          {area("description", ui.reports.observations, 4000, 3)}
        </div>
      </div>

      <div className="flex min-h-11 items-center gap-3 md:min-h-0">
        <Checkbox
          id={`${id}-resolve`}
          checked={values.markResolved}
          onCheckedChange={(next) => setValues({ ...values, markResolved: next === true })}
        />
        <Label htmlFor={`${id}-resolve`} className="text-base font-normal">
          {words?.reports.markResolved ?? ui.reports.markDone}
        </Label>
      </div>

      {create.isError && <ErrorNotice error={create.error} action="fileReport" onRetry={submit} />}
      <Button type="submit" disabled={create.isPending}>
        {create.isPending ? ui.reports.submitting : ui.reports.submit}
      </Button>
    </form>
  );
}

/** A defect in the picker: people recognise the photo before they recognise a line and a kilometre. */
const DefectOption = ({ defect }: { defect: DefectSummary }) => (
  <span className="flex items-center gap-3">
    <Thumbnail defect={defect} className="size-12" />
    <span className="min-w-0">
      <span className="flex flex-wrap gap-x-3">
        <span className="font-semibold">{defect.displayName}</span>
        <SeverityLabel severity={defect.severity} />
      </span>
      <span className="block text-sm text-muted-foreground [overflow-wrap:anywhere] first-letter:uppercase">
        {[placeName(defect.location), lineName(defect.location)].filter(Boolean).join(", ")}
      </span>
    </span>
  </span>
);
