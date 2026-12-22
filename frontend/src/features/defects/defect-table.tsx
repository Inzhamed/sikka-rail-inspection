import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { SeverityLabel } from "@/components/severity-mark";
import { StatusTrack } from "@/components/status-track";
import { ui } from "@/content/ui";
import { DefectRowContent, ROW, Thumbnail } from "@/features/defects/defect-row";
import type { Sorting, SortKey } from "@/features/defects/list-params";
import type { DefectSummary } from "@/lib/api/types";
import { lineName, placeName } from "@/lib/cities";
import { formatDate, relativeTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

const detailUrl = (defect: DefectSummary) => `/map?defect=${defect.id}`;

interface DefectTableProps {
  defects: DefectSummary[];
  sorting: Sorting;
  onSort: (key: SortKey) => void;
  originOf: (defect: DefectSummary) => string | null;
}

const CELL = "px-3 py-2 first:pl-6 last:pr-6";

export function DefectTable({ defects, sorting, onSort, originOf }: DefectTableProps) {
  const { columns } = ui.defects;
  return (
    <table className="w-full border-t bg-card tabular-nums">
      <thead>
        <tr>
          <Head className="w-20">
            <span className="sr-only">{columns.photo}</span>
          </Head>
          <Head>{columns.defect}</Head>
          <SortableHead name="severity" sorting={sorting} onSort={onSort}>
            {columns.severity}
          </SortableHead>
          <Head>{columns.status}</Head>
          <Head>{columns.where}</Head>
          <SortableHead name="date" sorting={sorting} onSort={onSort}>
            {columns.when}
          </SortableHead>
        </tr>
      </thead>
      <tbody>
        {defects.map((defect) => (
          // The link covers the row, so the whole row opens the defect and is still one stop for the keyboard.
          <tr key={defect.id} className="relative border-t hover:bg-accent has-[:focus-visible]:bg-accent">
            <td className={CELL}>
              <Thumbnail defect={defect} className="size-12" />
            </td>
            <td className={CELL}>
              <Link
                to={detailUrl(defect)}
                className="font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
              >
                {defect.displayName}
              </Link>
              <Second>{originOf(defect)}</Second>
            </td>
            <td className={CELL}>
              <SeverityLabel severity={defect.severity} />
            </td>
            <td className={CELL}>
              <StatusTrack status={defect.status} />
              {defect.assignedTo && <Second>{defect.assignedTo}</Second>}
            </td>
            <td className={CELL}>
              <span className="block first-letter:uppercase">{placeName(defect.location)}</span>
              <Second>{lineName(defect.location)}</Second>
            </td>
            <td className={cn(CELL, "whitespace-nowrap")}>
              {formatDate(defect.detectedAt)}
              <Second>{relativeTime(defect.detectedAt)}</Second>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Second = ({ children }: { children: ReactNode }) =>
  children ? (
    <span className="block min-w-32 text-sm text-muted-foreground [overflow-wrap:anywhere]">{children}</span>
  ) : null;

interface HeadProps {
  children: ReactNode;
  className?: string;
  sort?: "ascending" | "descending" | "none";
}

function Head({ children, className, sort }: HeadProps) {
  return (
    <th
      scope="col"
      aria-sort={sort}
      className={cn(
        // Stays below the top bar. The line is a shadow because borders of a table scroll away.
        "sticky top-14 z-10 h-10 bg-card px-3 text-left text-sm font-semibold text-muted-foreground shadow-[0_1px_0_rgb(var(--border))] first:pl-6 last:pr-6",
        className,
      )}
    >
      {children}
    </th>
  );
}

interface SortableHeadProps {
  name: SortKey;
  sorting: Sorting;
  onSort: (key: SortKey) => void;
  children: ReactNode;
}

function SortableHead({ name, sorting, onSort, children }: SortableHeadProps) {
  const active = sorting.key === name;
  const Icon = !active ? ArrowUpDown : sorting.descending ? ArrowDown : ArrowUp;
  return (
    <Head sort={!active ? "none" : sorting.descending ? "descending" : "ascending"}>
      <button
        type="button"
        onClick={() => onSort(name)}
        className={cn("-mx-2 flex h-9 items-center gap-1.5 rounded px-2 hover:bg-accent", active && "text-foreground")}
      >
        {children}
        <Icon className={cn("size-3.5", !active && "opacity-60")} aria-hidden="true" />
      </button>
    </Head>
  );
}

/** The same rows for a phone, where six columns would scroll sideways. */
export function DefectRows({ defects, originOf }: Pick<DefectTableProps, "defects" | "originOf">) {
  return (
    <ul aria-label={ui.defects.title} className="divide-y border-t bg-card">
      {defects.map((defect) => (
        <li key={defect.id}>
          <Link to={detailUrl(defect)} className={cn(ROW, "focus-visible:-outline-offset-2")}>
            <DefectRowContent defect={defect} origin={originOf(defect)} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
