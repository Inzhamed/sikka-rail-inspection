import { reportWords } from "@/content/reports";
import type { Report } from "@/lib/api/types";

export type ReportPart = "title" | "action" | "timeRequired" | "technician" | "materials" | "description";
export type ReportText = Pick<Report, ReportPart>;

/** The parts people write, in the order of the form. The limits are the server's. Without `rows` it is one line. */
export const REPORT_PARTS: Record<ReportPart, { label: string; maxLength: number; rows?: number }> = {
  title: { label: reportWords.reportTitle, maxLength: 120 },
  action: { label: reportWords.workDone, maxLength: 2000, rows: 4 },
  timeRequired: { label: reportWords.timeSpent, maxLength: 80 },
  technician: { label: reportWords.technician, maxLength: 80 },
  materials: { label: reportWords.materials, maxLength: 2000, rows: 2 },
  description: { label: reportWords.observations, maxLength: 4000, rows: 3 },
};
export const PARTS = Object.keys(REPORT_PARTS) as ReportPart[];

/** What is wrong with a part that can't be empty. */
export const missingText = ({ title, technician }: Pick<ReportText, "title" | "technician">) => ({
  title: !title.trim() && reportWords.titleMissing,
  technician: !technician.trim() && reportWords.technicianMissing,
});
