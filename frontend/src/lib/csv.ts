import type { DefectSummary } from "@/lib/api/types";
import { nearestCity } from "@/lib/cities";

type Cell = string | number | null;

/**
 * Text that starts with one of these runs as a formula in Excel or Sheets, and names and lines are typed by users.
 * A leading apostrophe makes it plain text. Numbers keep their minus sign.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

function escapeCell(cell: Cell): string {
  if (cell === null) return "";
  if (typeof cell === "number") return String(cell);
  const text = FORMULA_START.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const toCsv = (rows: Cell[][]): string => rows.map((row) => row.map(escapeCell).join(",")).join("\r\n");

export function defectsToCsv(defects: DefectSummary[]): string {
  const columns: [string, (defect: DefectSummary) => Cell][] = [
    ["id", (d) => d.id],
    ["type", (d) => d.displayName],
    ["severity", (d) => d.severity],
    ["status", (d) => d.status],
    ["found_by", (d) => d.foundBy],
    ["score", (d) => (d.confidence === null ? null : Number(d.confidence.toFixed(3)))],
    ["latitude", (d) => d.location.lat],
    ["longitude", (d) => d.location.lng],
    ["line", (d) => d.location.trackId],
    ["km", (d) => d.location.kmMarker],
    ["near", (d) => nearestCity(d.location).city.name],
    ["near_km", (d) => Math.round(nearestCity(d.location).km)],
    ["found_at", (d) => d.detectedAt],
    ["photo_taken_at", (d) => d.photoTakenAt],
    ["resolved_at", (d) => d.resolvedAt],
    ["team", (d) => d.assignedTo],
    ["source", (d) => d.source],
  ];
  return toCsv([columns.map(([name]) => name), ...defects.map((defect) => columns.map(([, read]) => read(defect)))]);
}

export function downloadCsv(filename: string, csv: string): void {
  // The byte order mark makes Excel read accents correctly.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  // Safari starts the download after click() returns, so the URL has to outlive it.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
