import { ArrowLeft, Printer } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DetectionFigure } from "@/components/detection-figure";
import { Nameplate } from "@/components/nameplate";
import { SeverityLabel } from "@/components/severity-mark";
import { StatusTrack } from "@/components/status-track";
import { Button, ButtonLink } from "@/components/ui/button";
import { reportWords } from "@/content/reports";
import { ui } from "@/content/ui";
import { useDefect } from "@/features/defects/queries";
import { CorrectReport } from "@/features/reports/correct-report";
import { PARTS, REPORT_PARTS } from "@/features/reports/report-parts";
import type { Report } from "@/lib/api/types";
import { lineName, placeName } from "@/lib/cities";
import { formatDate, formatDateTime } from "@/lib/dates";
import { photoFindings } from "@/lib/defects";
import { imageUrl } from "@/lib/images";
import { wordsFor } from "@/lib/words";

/**
 * Paper is white whatever the theme. The app's frame hides itself in print, so what is left is this sheet, sized so
 * that a report of a few paragraphs fits one A4 page.
 */
const PRINT =
  "print:max-w-none print:border-0 print:p-0 print:text-sm print:[--background:255_255_255] print:[--border:190_198_203] print:[--card:255_255_255] print:[--foreground:20_33_43] print:[--muted-foreground:76_91_102] print:[--primary:18_64_143] print:[--severity-critical:168_18_28] print:[--severity-high:207_71_17] print:[--severity-low:18_64_143] print:[--severity-medium:238_154_43] [print-color-adjust:exact]";

/** One report as a document: to read, to print or to save as a PDF. */
export function ReportSheet({ report }: { report: Report }) {
  const { data: defect } = useDefect(report.defectId);
  const words = wordsFor(defect?.kind ?? "damage");
  const [isCorrecting, setIsCorrecting] = useState(false);
  const correctButton = useRef<HTMLButtonElement>(null);
  const wasCorrecting = useRef(false);
  useEffect(() => {
    if (wasCorrecting.current && !isCorrecting) correctButton.current?.focus();
    wasCorrecting.current = isCorrecting;
  }, [isCorrecting]);

  const facts: [string, ReactNode][] = [
    [reportWords.defect, defect?.displayName],
    [ui.severity.label, defect && <SeverityLabel severity={defect.severity} />],
    [ui.status.label, defect && <StatusTrack status={defect.status} />],
    [ui.defect.place, defect && <span className="block first-letter:uppercase">{placeName(defect.location)}</span>],
    [ui.defect.location, defect && lineName(defect.location)],
    [ui.defect.coordinates, defect && `${defect.location.lat.toFixed(5)}, ${defect.location.lng.toFixed(5)}`],
    [ui.defect.photoTaken, defect?.photoTakenAt && formatDate(defect.photoTakenAt)],
    [ui.defect.found, defect && formatDate(defect.detectedAt)],
    [reportWords.technician, report.technician],
    [reportWords.timeSpent, report.timeRequired],
  ];

  return (
    <div className="p-4 md:p-6 print:p-0">
      <style>{"@page { size: A4; margin: 15mm; } @media print { body { background: #fff; } }"}</style>
      <div className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 print:hidden">
        <ButtonLink variant="ghost" className="-ml-3 px-3" to="/reports">
          <ArrowLeft aria-hidden="true" />
          {reportWords.all}
        </ButtonLink>
        {!isCorrecting && (
          <div className="flex flex-wrap justify-end gap-2">
            {report.canEdit && (
              <Button ref={correctButton} variant="outline" onClick={() => setIsCorrecting(true)}>
                {reportWords.correct.action}
              </Button>
            )}
            <Button onClick={() => window.print()}>
              <Printer aria-hidden="true" />
              {reportWords.print}
            </Button>
          </div>
        )}
      </div>
      {isCorrecting && <CorrectReport report={report} onClose={() => setIsCorrecting(false)} />}

      <article
        hidden={isCorrecting}
        aria-label={report.title}
        className={`mx-auto max-w-3xl space-y-6 border bg-card p-5 text-foreground md:p-10 print:space-y-5 ${PRINT}`}
      >
        <header className="flex items-center justify-between gap-4">
          <Nameplate className="h-14" />
          <div className="text-right">
            <p className="font-semibold">{words.reports.sheet}</p>
            <p className="text-muted-foreground">{formatDateTime(report.createdAt)}</p>
          </div>
        </header>
        <h2 className="border-t pt-5 text-2xl font-semibold [overflow-wrap:anywhere]">{report.title}</h2>

        <div className="grid items-start gap-6 md:grid-cols-[15rem,1fr] print:grid-cols-[60mm,1fr]">
          {defect && (
            <DetectionFigure
              src={imageUrl(defect.photoId)}
              alt={ui.inspect.photoAlt(defect.displayName)}
              imageSize={defect.imageSize}
              detections={photoFindings(defect).detections}
              railBox={defect.railBox}
              maxHeight="20rem"
              loading="eager"
            />
          )}
          <dl className="grid grid-cols-[auto,1fr] content-start gap-x-6 gap-y-1.5">
            {facts
              .filter(([, value]) => value)
              .map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd className="min-w-0 tabular-nums [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
          </dl>
        </div>

        <Part title={reportWords.workDone} text={report.action} />
        <Part title={reportWords.materials} text={report.materials} />
        <Part title={reportWords.observations} text={report.description} />

        <footer className="border-t pt-4 text-sm text-muted-foreground">
          <p className="[overflow-wrap:anywhere]">{reportWords.filedBy(report.createdBy)}</p>
          {report.corrections.map((correction, index) => (
            <Correction key={index} correction={correction} />
          ))}
          {defect?.source === "seed" && <p>{reportWords.sampleSheet}</p>}
        </footer>
      </article>
    </div>
  );
}

/** Who corrected it and when, on paper too. What it said before is only on screen. */
function Correction({ correction: { previous, changedBy, changedAt } }: { correction: Report["corrections"][number] }) {
  const parts = PARTS.filter((part) => previous[part] !== null);
  const names = parts.map((part) => REPORT_PARTS[part].label.toLowerCase()).join(", ");
  return (
    <div className="mt-2 [overflow-wrap:anywhere]">
      <p>{reportWords.correct.by(changedBy, formatDateTime(changedAt), names)}</p>
      <details className="print:hidden">
        <summary className="min-h-6 w-fit cursor-pointer text-link">{reportWords.correct.before}</summary>
        <dl className="mt-1 space-y-1 border-l-2 pl-3">
          {parts.map((part) => (
            <div key={part}>
              <dt className="font-semibold">{REPORT_PARTS[part].label}</dt>
              <dd className="max-w-prose whitespace-pre-line">{previous[part] || reportWords.unwritten}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

function Part({ title, text }: { title: string; text: string }) {
  return (
    <section className="space-y-1">
      <h3 className="font-semibold">{title}</h3>
      {text ? (
        <p className="max-w-prose whitespace-pre-line [overflow-wrap:anywhere] print:max-w-none">{text}</p>
      ) : (
        <p className="text-muted-foreground">{reportWords.unwritten}</p>
      )}
    </section>
  );
}
