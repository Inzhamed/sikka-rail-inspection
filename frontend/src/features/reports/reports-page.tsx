import { useId, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { useSession } from "@/app/services";
import { ErrorNotice } from "@/components/error-notice";
import { PageHeader } from "@/components/page-header";
import { EmptyState, QueryState } from "@/components/query-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ui } from "@/content/ui";
import { useDefects } from "@/features/defects/queries";
import { useCreateReport, useReports } from "@/features/reports/queries";
import type { DefectSummary, Report } from "@/lib/api/types";
import { formatDate } from "@/lib/dates";
import { locationLabel } from "@/lib/defects";
import { isOpen } from "@/lib/severity";

export default function ReportsPage() {
  const defects = useDefects();
  const reports = useReports();

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PageHeader title={ui.reports.title} />
      <div className="grid gap-8 xl:grid-cols-[3fr,2fr]">
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">{ui.reports.newReport}</h2>
          <QueryState
            resource={defects}
            action="loadDefects"
            isEmpty={({ items }) => !items.some(canReportOn)}
            empty={
              <EmptyState
                action={
                  <Button asChild>
                    <Link to="/inspect">{ui.inspect.title}</Link>
                  </Button>
                }
              >
                {ui.reports.nothingToReport}
              </EmptyState>
            }
          >
            {({ items }) => <ReportForm defects={items.filter(canReportOn)} />}
          </QueryState>
        </section>
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">{ui.reports.recent}</h2>
          <QueryState
            resource={reports}
            action="loadReports"
            isEmpty={(items) => items.length === 0}
            empty={<EmptyState>{ui.reports.empty}</EmptyState>}
          >
            {(items) => <ReportList reports={items} />}
          </QueryState>
        </section>
      </div>
    </div>
  );
}

const canReportOn = (defect: DefectSummary) => defect.canEdit && isOpen(defect);

const BLANK = { action: "", materials: "", description: "", timeRequired: "", markResolved: true };

function ReportForm({ defects }: { defects: DefectSummary[] }) {
  const { user } = useSession();
  const id = useId();
  const create = useCreateReport();
  // The defect lives in the address (?defect=...), so other pages can link here.
  const [params, setParams] = useSearchParams();
  const defect = defects.find((item) => item.id === params.get("defect"));
  const [form, setForm] = useState(BLANK);
  const [technician, setTechnician] = useState(user?.name ?? "");
  // Null until someone types. An emptied title is "", so it stays empty and is not filled in again.
  const [typedTitle, setTypedTitle] = useState<string | null>(null);
  const title =
    typedTitle ?? (defect ? ui.reports.defaultTitle(defect.displayName, locationLabel(defect.location)) : "");

  const choose = (defectId: string) => {
    setTypedTitle(null);
    setParams({ defect: defectId }, { replace: true });
  };

  const submit = () => {
    if (!defect || !title.trim() || !technician.trim()) return;
    create.mutate(
      { ...form, defectId: defect.id, title, technician },
      {
        onSuccess: () => {
          toast(form.markResolved ? ui.toast.reportFiledAndResolved : ui.toast.reportFiled);
          setForm(BLANK);
          setTypedTitle(null);
          setParams({}, { replace: true });
        },
      },
    );
  };

  const area = (key: "action" | "materials" | "description", label: string, maxLength: number) => (
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <Textarea
        id={`${id}-${key}`}
        value={form[key]}
        maxLength={maxLength}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })}
      />
    </div>
  );

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-defect`}>{ui.reports.defect}</Label>
        <Select value={defect?.id ?? ""} onValueChange={choose}>
          <SelectTrigger id={`${id}-defect`}>
            <SelectValue placeholder={ui.reports.chooseDefect} />
          </SelectTrigger>
          <SelectContent>
            {defects.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.displayName}, {locationLabel(item.location)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-title`}>{ui.reports.reportTitle}</Label>
        <Input
          id={`${id}-title`}
          value={title}
          maxLength={120}
          required
          onChange={(event) => setTypedTitle(event.target.value)}
        />
      </div>
      {area("action", ui.reports.workDone, 2000)}
      {area("materials", ui.reports.materials, 2000)}
      {area("description", ui.reports.observations, 4000)}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-technician`}>{ui.reports.technician}</Label>
          <Input
            id={`${id}-technician`}
            value={technician}
            maxLength={80}
            required
            onChange={(event) => setTechnician(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-time`}>{ui.reports.timeSpent}</Label>
          <Input
            id={`${id}-time`}
            value={form.timeRequired}
            maxLength={80}
            onChange={(event) => setForm({ ...form, timeRequired: event.target.value })}
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${id}-resolve`}
          checked={form.markResolved}
          onCheckedChange={(checked) => setForm({ ...form, markResolved: checked === true })}
        />
        <Label htmlFor={`${id}-resolve`} className="font-normal">
          {ui.reports.markResolved}
        </Label>
      </div>
      {create.isError && <ErrorNotice error={create.error} action="fileReport" onRetry={submit} />}
      <Button type="submit" disabled={!defect || !title.trim() || !technician.trim() || create.isPending}>
        {create.isPending ? ui.reports.submitting : ui.reports.submit}
      </Button>
    </form>
  );
}

function ReportList({ reports }: { reports: Report[] }) {
  return (
    <ul className="divide-y border-y">
      {reports.map((report) => (
        <li key={report.id} className="space-y-1 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <Link to={`/map?defect=${report.defectId}`} className="font-semibold text-link underline">
              {report.title}
            </Link>
            <span className="whitespace-nowrap text-sm text-muted-foreground">{formatDate(report.createdAt)}</span>
          </div>
          {report.action && <p>{report.action}</p>}
          <p className="text-sm text-muted-foreground">
            {ui.reports.filedBy(report.technician)}
            {report.timeRequired && `, ${report.timeRequired}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
