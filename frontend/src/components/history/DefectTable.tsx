import { format } from "date-fns";
import { FileText, MapPin } from "lucide-react";
import { DefectImage } from "@/components/defect-image";
import { SeverityBadge, SourceBadge, StatusBadge } from "@/components/history/DefectBadges";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { locationLabel } from "@/lib/defects";
import type { Defect } from "@/lib/types";

interface DefectTableProps {
  defects: Defect[];
  onViewMap: (defect: Defect) => void;
  onCreateReport?: (defect: Defect) => void;
  canReport: (defect: Defect) => boolean;
}

export function DefectTable({ defects, onViewMap, onCreateReport, canReport }: DefectTableProps) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-16">Photo</TableHead>
            <TableHead>Defect</TableHead>
            <TableHead>Severity</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Location</TableHead>
            <TableHead>Detected</TableHead>
            <TableHead>Assigned</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {defects.length > 0 ? (
            defects.map((defect) => (
              <TableRow key={defect.id}>
                <TableCell className="py-2">
                  <DefectImage
                    imageId={defect.imageId}
                    alt={defect.displayName}
                    className="h-12 w-12 rounded"
                    zoomable={false}
                  />
                </TableCell>
                <TableCell>
                  <div className="font-medium">{defect.displayName}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    {(defect.confidence * 100).toFixed(0)}% <SourceBadge defect={defect} />
                  </div>
                </TableCell>
                <TableCell>
                  <SeverityBadge severity={defect.severity} />
                </TableCell>
                <TableCell>
                  <StatusBadge status={defect.status} />
                </TableCell>
                <TableCell className="whitespace-nowrap">{locationLabel(defect)}</TableCell>
                <TableCell className="whitespace-nowrap">{format(new Date(defect.detectedAt), "PP")}</TableCell>
                <TableCell className="max-w-[140px] truncate">{defect.assignedTo ?? "—"}</TableCell>
                <TableCell className="space-x-2 whitespace-nowrap text-right">
                  <Button variant="outline" size="sm" className="h-8" onClick={() => onViewMap(defect)}>
                    <MapPin className="mr-1 h-3.5 w-3.5" />
                    Map
                  </Button>
                  {onCreateReport && canReport(defect) && (
                    <Button variant="outline" size="sm" className="h-8" onClick={() => onCreateReport(defect)}>
                      <FileText className="mr-1 h-3.5 w-3.5" />
                      Report
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                No defects match these filters.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
