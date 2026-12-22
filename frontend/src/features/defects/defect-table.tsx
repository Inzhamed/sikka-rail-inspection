import { Link } from "react-router";
import { SeverityLabel } from "@/components/severity-mark";
import { StatusTrack } from "@/components/status-track";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ui } from "@/content/ui";
import type { DefectSummary } from "@/lib/api/types";
import { formatDate } from "@/lib/dates";
import { locationLabel } from "@/lib/defects";
import { imageUrl } from "@/lib/images";

export function DefectTable({ defects }: { defects: DefectSummary[] }) {
  const { columns } = ui.defects;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{columns.photo}</TableHead>
          <TableHead>{columns.defect}</TableHead>
          <TableHead>{columns.severity}</TableHead>
          <TableHead>{columns.status}</TableHead>
          <TableHead>{columns.where}</TableHead>
          <TableHead>{columns.when}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {defects.map((defect) => (
          <TableRow key={defect.id}>
            <TableCell className="py-2">
              <img
                src={imageUrl(defect.thumbnailId)}
                alt=""
                width={48}
                height={48}
                loading="lazy"
                className="size-12 bg-muted object-cover"
              />
            </TableCell>
            <TableCell>
              <Link to={`/map?defect=${defect.id}`} className="font-semibold text-link underline">
                {defect.displayName}
              </Link>
            </TableCell>
            <TableCell>
              <SeverityLabel severity={defect.severity} />
            </TableCell>
            <TableCell>
              <StatusTrack status={defect.status} />
            </TableCell>
            <TableCell className="whitespace-nowrap">{locationLabel(defect.location)}</TableCell>
            <TableCell className="whitespace-nowrap">{formatDate(defect.detectedAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
