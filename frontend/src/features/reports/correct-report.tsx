import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { Button } from "@/components/ui/button";
import { reportWords } from "@/content/reports";
import { useCorrectReport } from "@/features/reports/queries";
import { ReportField } from "@/features/reports/report-field";
import { missingText, PARTS, type ReportPart, type ReportText } from "@/features/reports/report-parts";
import { ApiError } from "@/lib/api/error";
import type { Report } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";

const words = reportWords.correct;

/** Changes what a filed report says. The server keeps what it said before. */
export function CorrectReport({ report, onClose }: { report: Report; onClose: () => void }) {
  const queryClient = useQueryClient();
  const update = useCorrectReport(report.id);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  /** Only the parts that were touched here, so the others show what a colleague makes of them. */
  const [typed, setTyped] = useState<Partial<ReportText>>({});
  /** The corrections the person has been told about. A newer one makes the server refuse this one. */
  const [seen, setSeen] = useState(report.corrections.length);
  const [checked, setChecked] = useState(false);
  const values: ReportText = { ...report, ...typed };
  const problems: Partial<Record<ReportPart, string | false>> = missingText(values);

  const submit = () => {
    if (update.isPending) return;
    const wrong = PARTS.find((part) => problems[part]);
    if (wrong) {
      setChecked(true);
      form.current?.querySelector<HTMLElement>(`[data-field=${wrong}]`)?.focus();
      return;
    }
    const changed = PARTS.filter((part) => values[part].trim() !== report[part]);
    if (changed.length === 0) return onClose();
    update.mutate(
      { seenCorrections: seen, ...Object.fromEntries(changed.map((part) => [part, values[part].trim()])) },
      {
        onSuccess: () => {
          toast(words.done);
          onClose();
        },
        onError: () => {
          const latest = queryClient.getQueryData<Report[]>(queryKeys.reports)?.find(({ id }) => id === report.id);
          if (latest) setSeen(latest.corrections.length);
        },
      },
    );
  };

  // A 409 is also the answer when the limit of corrections is reached: then nothing was overtaken.
  const { error } = update;
  const isOvertaken = error instanceof ApiError && error.status === 409 && !error.detail?.includes("at most");

  return (
    <form
      ref={form}
      noValidate
      className="mx-auto max-w-3xl space-y-5 border bg-card p-5 md:p-10"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit();
      }}
    >
      <div>
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold outline-none">
          {words.title}
        </h2>
        <p className="text-muted-foreground">{words.hint}</p>
      </div>
      {PARTS.map((part) => (
        <ReportField
          key={part}
          part={part}
          value={values[part]}
          error={checked && problems[part]}
          onChange={(value) => setTyped({ ...typed, [part]: value })}
        />
      ))}
      {update.isError && (
        <ErrorNotice error={error} action="updateDefect">
          {isOvertaken ? words.conflict : undefined}
        </ErrorNotice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" aria-disabled={update.isPending}>
          {update.isPending ? words.saving : words.save}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          {words.cancel}
        </Button>
      </div>
    </form>
  );
}
