import { ImagePlus } from "lucide-react";
import { DetectionFigure } from "@/components/detection-figure";
import { ui } from "@/content/ui";
import { FileButton } from "@/features/inspect/photo-buttons";
import { strings } from "@/features/inspect/strings";
import type { InspectionResult } from "@/lib/api/types";
import { cn } from "@/lib/utils";

export type View = "photo" | "closeup";

interface PhotoViewProps {
  src: string;
  title: string;
  size: readonly [number, number];
  result: InspectionResult | null;
  isInspecting: boolean;
  view: View;
  onViewChange: (view: View) => void;
  focus: number;
  /** On the button that takes the next photo. */
  fileLabel: string;
  onFile: (file: File | undefined) => void;
}

/** A photo that is taller than the window would hide its own result. Room for the bar above and the buttons below. */
const MAX_HEIGHT = "calc(100dvh - 9.5rem)";

/** The photo is the screen: as large as it fits, with what the model found drawn on it. */
export function PhotoView(props: PhotoViewProps) {
  const { src, title, size, result, isInspecting, view, onViewChange, focus, fileLabel, onFile } = props;
  const hasFinding = Boolean(result?.primary);
  // The box of a healthy rail covers the whole photo and marks nothing.
  const detections = hasFinding ? result?.detections : undefined;
  const views: [View, string][] = [
    ["photo", ui.inspect.viewPhoto],
    ["closeup", ui.inspect.viewCloseUp],
  ];
  return (
    <div className="space-y-3">
      <div className="-mx-4 md:mx-0">
        <DetectionFigure
          // A new photo or a new result draws its boxes again.
          key={`${src} ${result ? "result" : "waiting"}`}
          src={src}
          alt={ui.inspect.photoAlt(title)}
          imageSize={size}
          detections={detections}
          railBox={result?.railBox}
          view={hasFinding ? view : "photo"}
          focus={focus}
          busy={isInspecting}
          animate
          zoomable
          loading="eager"
          maxHeight={MAX_HEIGHT}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {hasFinding && (
          <div role="group" aria-label={strings.view} className="flex">
            {views.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                onClick={() => onViewChange(value)}
                className={cn(
                  "h-11 border border-input px-4 font-semibold first:rounded-l last:-ml-px last:rounded-r focus-visible:z-10 md:h-10",
                  view === value ? "bg-foreground text-background" : "bg-card hover:bg-accent",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <FileButton label={fileLabel} onFile={onFile} variant="outline" className="ml-auto">
          <ImagePlus aria-hidden="true" />
        </FileButton>
      </div>
    </div>
  );
}
