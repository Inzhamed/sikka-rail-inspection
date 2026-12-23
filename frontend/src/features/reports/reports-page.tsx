import { Link, useSearchParams } from "react-router";
import { PageHeader } from "@/components/page-header";
import { EmptyState, QueryState } from "@/components/query-state";
import { ButtonLink } from "@/components/ui/button";
import { reportWords } from "@/content/reports";
import { ui } from "@/content/ui";
import { useDefects } from "@/features/defects/queries";
import { useReports } from "@/features/reports/queries";
import { ReportForm } from "@/features/reports/report-form";
import { ReportSheet } from "@/features/reports/report-sheet";
import type { DefectSummary, Report } from "@/lib/api/types";
import { formatDate } from "@/lib/dates";
import { isOpen } from "@/lib/severity";

export default function ReportsPage() {
  const reports = useReports();
  const [params] = useSearchParams();
  const reportId = params.get("report");

  return (
    <>
      <PageHeader title={reportWords.title} />
      {reportId ? (
        <QueryState
          resource={reports}
          action="loadReports"
          className="p-4 md:p-6"
          isEmpty={(items) => !items.some(({ id }) => id === reportId)}
          empty={
            <EmptyState
              action={
                <ButtonLink variant="outline" to="/reports">
                  {reportWords.all}
                </ButtonLink>
              }
            >
              {ui.errors.byStatus[404]}
            </EmptyState>
          }
        >
          {(items) => <ReportSheet report={items.find(({ id }) => id === reportId)!} />}
        </QueryState>
      ) : (
        <div className="flex flex-1 flex-col xl:grid xl:grid-cols-[minmax(0,1fr),25rem]">
          <NewReport />
          <section className="border-t bg-card xl:border-l xl:border-t-0">
            <h2 className="border-b px-4 py-3 text-xl font-semibold md:px-6 xl:px-5">{reportWords.recent}</h2>
            <QueryState
              resource={reports}
              action="loadReports"
              className="px-4 py-3 md:px-6 xl:px-5"
              isEmpty={(items) => items.length === 0}
              empty={<EmptyState>{reportWords.empty}</EmptyState>}
            >
              {(items) => <ReportList reports={items} />}
            </QueryState>
          </section>
        </div>
      )}
    </>
  );
}

const canReportOn = (defect: DefectSummary) => defect.canEdit && isOpen(defect);

function NewReport() {
  const defects = useDefects();
  // Only looked at when nothing is open.
  const allClosed = defects.data?.items.some(({ canEdit }) => canEdit);
  return (
    <section className="space-y-4 px-4 py-5 md:px-6">
      <h2 className="text-xl font-semibold">{reportWords.newReport}</h2>
      <QueryState
        resource={defects}
        action="loadDefects"
        isEmpty={({ items }) => !items.some(canReportOn)}
        empty={
          <div className="max-w-md space-y-4">
            <p className="text-muted-foreground">{allClosed ? reportWords.allClosed : reportWords.nothingToReport}</p>
            <div className="flex flex-wrap gap-3">
              {allClosed && <ButtonLink to="/defects">{reportWords.seeDefects}</ButtonLink>}
              <ButtonLink to="/inspect" variant={allClosed ? "outline" : "default"}>
                {ui.inspect.action}
              </ButtonLink>
            </div>
          </div>
        }
      >
        {({ items }) => <ReportForm defects={items.filter(canReportOn)} />}
      </QueryState>
    </section>
  );
}

function ReportList({ reports }: { reports: Report[] }) {
  return (
    <ul className="divide-y">
      {reports.map((report) => (
        <li
          key={report.id}
          className="relative px-4 py-3 [contain-intrinsic-size:auto_90px] [content-visibility:auto] hover:bg-accent md:px-6 xl:px-5"
        >
          <div className="flex items-baseline justify-between gap-3">
            <Link
              to={`/reports?report=${report.id}`}
              className="min-w-0 font-semibold [overflow-wrap:anywhere] after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
            >
              {report.title}
            </Link>
            <span className="whitespace-nowrap text-sm text-muted-foreground">{formatDate(report.createdAt)}</span>
          </div>
          {report.action && <p className="line-clamp-2 [overflow-wrap:anywhere]">{report.action}</p>}
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {[report.technician, report.timeRequired].filter(Boolean).join(", ")}
          </p>
        </li>
      ))}
    </ul>
  );
}
