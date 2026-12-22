import type { CSSProperties } from "react";
import { DetectionBoxes, type BoxedDetection } from "@/components/detection-figure";
import type { Box } from "@/lib/api/types";
import { cropAspect } from "@/lib/boxes";
import { cn } from "@/lib/utils";

interface RailCropProps {
  src: string;
  alt: string;
  /** Width and height of the whole photo in pixels. */
  imageSize: readonly [number, number];
  /** The part of the photo to show. Null for all of it. */
  railBox: Box | null;
  /** Turned 90 degrees clockwise, as the model saw it. */
  rotated: boolean;
  detections?: BoxedDetection[];
  loading?: "lazy" | "eager";
  /** Set the width or the height here. The other one follows. */
  className?: string;
}

/** What the defect model looked at: the rail cut out of the photo, upright and in grayscale. Drawn with CSS only. */
export function RailCrop({ src, alt, imageSize, railBox, rotated, detections, loading, className }: RailCropProps) {
  const [x1, y1, x2, y2] = railBox ?? [0, 0, 1, 1];
  const region = { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  const aspect = cropAspect({ imageSize, railBox, rotated });
  // Before it is turned, the crop is as wide as the frame is high.
  const turned: CSSProperties = rotated
    ? { width: `${100 / aspect}%`, height: `${100 * aspect}%`, transform: "translate(-50%, -50%) rotate(90deg)" }
    : { width: "100%", height: "100%", transform: "translate(-50%, -50%)" };

  return (
    <div className={cn("relative overflow-hidden bg-muted", className)} style={{ aspectRatio: aspect }}>
      <div className="absolute left-1/2 top-1/2 overflow-hidden" style={turned}>
        <img
          src={src}
          alt={alt}
          loading={loading}
          decoding="async"
          className="absolute max-w-none grayscale"
          style={{
            left: `${(-region.x / region.width) * 100}%`,
            top: `${(-region.y / region.height) * 100}%`,
            width: `${100 / region.width}%`,
            height: `${100 / region.height}%`,
          }}
        />
        {detections && <DetectionBoxes detections={detections} region={region} />}
      </div>
    </div>
  );
}
