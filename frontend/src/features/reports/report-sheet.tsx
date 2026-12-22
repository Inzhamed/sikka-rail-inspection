import { ArrowLeft, Printer } from "lucide-react";
import type { ReactNode } from "react";
import { DetectionFigure } from "@/components/detection-figure";
import { Nameplate } from "@/components/nameplate";
import { SeverityLabel } from "@/components/severity-mark";
import { StatusTrack } from "@/components/status-track";
import { Button, ButtonLink } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { useDefect } from "@/features/defects/queries";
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

  const facts: [string, ReactNode][] = [
    [ui.reports.defect, defect?.displayName],
    [ui.severity.label, defect && <SeverityLabel severity={defect.severity} />],
    [ui.status.label, defect && <StatusTrack status={defect.status} />],
    [ui.defect.place, defect && <span className="block first-letter:uppercase">{placeName(defect.location)}</span>],
    [ui.defect.location, defect && lineName(defect.location)],
    [ui.defect.coordinates, defect && `${defect.location.lat.toFixed(5)}, ${defect.location.lng.toFixed(5)}`],
    [ui.defect.found, defect && formatDate(defect.detectedAt)],
    [ui.reports.technician, report.technician],
    [ui.reports.timeSpent, report.timeRequired],
  ];

  return (
    <div className="p-4 md:p-6 print:p-0">
      <style>{"@page { size: A4; margin: 15mm; } @media print { body { background: #fff; } }"}</style>
      <div className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 print:hidden">
        <ButtonLink variant="ghost" className="-ml-3 px-3" to="/reports">
          <ArrowLeft aria-hidden="true" />
          {ui.reports.all}
        </ButtonLink>
        <Button onClick={() => window.print()}>
          <Printer aria-hidden="true" />
          {ui.reports.print}
        </Button>
      </div>

      <article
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

        <Part title={ui.reports.workDone} text={report.action} />
        <Part title={ui.reports.materials} text={report.materials} />
        <Part title={ui.reports.observations} text={report.description} />

        <footer className="border-t pt-4 text-sm text-muted-foreground">
          <p className="[overflow-wrap:anywhere]">{ui.reports.filedBy(report.createdBy)}</p>
          {defect?.source === "seed" && <p>{ui.reports.sampleSheet}</p>}
        </footer>
      </article>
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
        <p className="text-muted-foreground">{ui.reports.unwritten}</p>
      )}
    </section>
  );
}
