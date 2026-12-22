import { SeverityLabel } from "@/components/severity-mark";
import { StatusTrack } from "@/components/status-track";
import type { DefectSummary } from "@/lib/api/types";
import { lineName, placeName } from "@/lib/cities";
import { relativeTime } from "@/lib/dates";
import { imageUrl } from "@/lib/images";
import { cn } from "@/lib/utils";

export const Thumbnail = ({ defect, className }: { defect: DefectSummary; className?: string }) => (
  <img
    src={imageUrl(defect.thumbnailId)}
    alt=""
    width={56}
    height={56}
    loading="lazy"
    decoding="async"
    className={cn("size-14 shrink-0 bg-muted object-cover", className)}
  />
);

/** Rows out of sight are not drawn, so a list of several hundred stays smooth. */
export const ROW =
  "flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-accent [contain-intrinsic-size:auto_72px] [content-visibility:auto]";

/** A defect in two lines, for lists. The columns line up from row to row, like a table without its header. */
export function DefectRowContent({ defect, origin }: { defect: DefectSummary; origin?: string | null }) {
  const line = lineName(defect.location);
  return (
    <>
      <Thumbnail defect={defect} />
      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_7.5rem] gap-x-3 gap-y-1">
        <span className="truncate">
          <span className="font-semibold">{defect.displayName}</span>{" "}
          <span className="text-sm text-muted-foreground max-[359px]:hidden">
            {origin ?? relativeTime(defect.detectedAt)}
          </span>
        </span>
        <SeverityLabel severity={defect.severity} />
        <span className="truncate text-sm text-muted-foreground first-letter:uppercase">
          {placeName(defect.location)}
        </span>
        <StatusTrack status={defect.status} className="text-sm" />
        {line && <span className="col-span-2 -mt-0.5 truncate text-sm text-muted-foreground">{line}</span>}
      </span>
    </>
  );
}
