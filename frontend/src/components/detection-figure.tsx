import { ImageOff, Maximize2, X } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";
import type { Box, Detection } from "@/lib/api/types";
import { FULL_PHOTO, closeUpRegion, describePosition, placeLabels, type LabelPosition, type Region } from "@/lib/boxes";
import { percent } from "@/lib/defects";
import { MARKS, photoTag } from "@/lib/severity";
import { cn } from "@/lib/utils";

type FigureDetection = Pick<Detection, "label" | "displayName" | "confidence" | "severity" | "box">;

export interface DetectionFigureProps {
  /** From imageUrl(), sampleUrl() or URL.createObjectURL(). */
  src: string;
  /** What the photo shows. The findings are described separately, from `detections`. */
  alt: string;
  /** Width and height of the photo in pixels. */
  imageSize: readonly [number, number];
  detections?: FigureDetection[];
  /** Outline of the rail that was cropped out for the model. */
  railBox?: Box | null;
  /** "closeup" shows a square around `focus`, with a 40% margin. */
  view?: "photo" | "closeup";
  /** Which detection the close-up is about. */
  focus?: number;
  /** Hides the labels, for small sizes. Boxes stay. */
  labels?: boolean;
  /** Adds a button that opens the photo as large as the screen allows. */
  zoomable?: boolean;
  /** Moves the reading line over the photo while the model works. */
  busy?: boolean;
  /** Fades the boxes in, for a result that has just arrived. */
  animate?: boolean;
  /** CSS length. The photo keeps its shape and gets narrower. */
  maxHeight?: string;
  loading?: "lazy" | "eager";
  className?: string;
}

/** A photo with what the model found drawn over it. Boxes are fractions of the photo, so any image size works. */
export function DetectionFigure({ zoomable = false, className, ...figure }: DetectionFigureProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);

  const open = () => {
    setZoomed(true);
    dialog.current?.showModal();
  };

  return (
    <div className={cn("relative", className)} style={{ width: frameWidth(figure) }}>
      <Frame {...figure} />
      {zoomable && (
        <>
          <Button
            variant="outline"
            size="icon"
            className="absolute bottom-2 right-2"
            onClick={open}
            aria-label={`Enlarge: ${figure.alt}`}
          >
            <Maximize2 aria-hidden="true" />
          </Button>
          <dialog
            ref={dialog}
            aria-label={figure.alt}
            onClose={() => setZoomed(false)}
            // The padding belongs to the dialog itself, so a click there is a click outside the photo.
            onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
            className="m-auto max-h-none max-w-none bg-transparent p-4 backdrop:bg-black/80"
          >
            {zoomed && (
              <div className="relative" style={{ width: frameWidth({ ...figure, maxHeight: "92dvh" }, "94vw") }}>
                <Frame {...figure} maxHeight="92dvh" loading="eager" animate={false} />
                <Button
                  variant="outline"
                  size="icon"
                  className="absolute right-2 top-2"
                  onClick={() => dialog.current?.close()}
                  aria-label={ui.common.close}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            )}
          </dialog>
        </>
      )}
    </div>
  );
}

type FrameProps = Omit<DetectionFigureProps, "zoomable" | "className">;

const DEFAULT_MAX_HEIGHT = "70dvh";

const aspectRatio = ({ imageSize: [width, height], view }: FrameProps) => (view === "closeup" ? 1 : width / height);

/** Width that keeps the shape of the photo inside `maxHeight`. */
const frameWidth = (props: FrameProps, available = "100%") =>
  `min(${available}, calc(${props.maxHeight ?? DEFAULT_MAX_HEIGHT} * ${aspectRatio(props)}))`;

const NO_DETECTIONS: FigureDetection[] = [];

function Frame(props: FrameProps) {
  const { src, alt, imageSize, detections = NO_DETECTIONS, railBox, view = "photo", focus = 0 } = props;
  const { labels = true, busy = false, animate = false, loading = "lazy" } = props;
  const [photoWidth, photoHeight] = imageSize;
  const descriptionId = useId();
  // Remembering which photo failed, not that one did, lets the next photo load by itself.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const focused = detections[focus]?.box;
  const region = useMemo(
    () => (view === "closeup" && focused ? closeUpRegion(focused, [photoWidth, photoHeight]) : FULL_PHOTO),
    [view, focused, photoWidth, photoHeight],
  );
  // The frame shows `region` of the photo, so the photo is this much larger than the frame and shifted.
  const photoStyle: CSSProperties = {
    left: `${(-region.x / region.width) * 100}%`,
    top: `${(-region.y / region.height) * 100}%`,
    width: `${100 / region.width}%`,
    height: `${100 / region.height}%`,
  };

  return (
    <figure className="relative w-full overflow-hidden bg-muted" style={{ aspectRatio: aspectRatio(props) }}>
      {failedSrc === src ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
          <ImageOff className="size-6" aria-hidden="true" />
          <p role="status">{ui.errors.failed.loadPhoto}</p>
          <Button variant="outline" size="sm" onClick={() => setFailedSrc(null)}>
            {ui.common.retry}
          </Button>
        </div>
      ) : (
        <>
          <img
            src={src}
            alt={alt}
            aria-describedby={descriptionId}
            width={photoWidth}
            height={photoHeight}
            loading={loading}
            decoding="async"
            onError={() => setFailedSrc(src)}
            className="absolute max-w-none"
            style={photoStyle}
          />
          <div className={cn("absolute inset-0", animate && "animate-in fade-in-0 duration-200")} aria-hidden="true">
            <DetectionBoxes detections={detections} railBox={railBox} region={region} />
            {labels && <Labels detections={detections} region={region} />}
          </div>
          {busy && <ReadingLine />}
        </>
      )}
      <figcaption id={descriptionId} className="sr-only">
        {busy ? ui.inspect.inspecting : describe(detections)}
      </figcaption>
    </figure>
  );
}

function describe(detections: FigureDetection[]): string {
  if (!detections.length) return "";
  return detections
    .map(({ displayName, confidence, severity, box }) =>
      [displayName, severity && MARKS[severity].label, ui.inspect.score(confidence), `in ${describePosition(box)}`]
        .filter(Boolean)
        .join(", "),
    )
    .join(". ")
    .concat(".");
}

export type BoxedDetection = Pick<Detection, "box" | "severity">;

interface DetectionBoxesProps {
  detections: BoxedDetection[];
  railBox?: Box | null;
  /** The part of the photo that fills the frame. */
  region?: Region;
}

/** Outlines over a photo that fills its frame. Decorative: say in words what they mark. */
export function DetectionBoxes({ detections, railBox, region = FULL_PHOTO }: DetectionBoxesProps) {
  return (
    <svg
      viewBox={`${region.x} ${region.y} ${region.width} ${region.height}`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
      aria-hidden="true"
    >
      {railBox && <Outline box={railBox} color="rgb(var(--photo-low))" width={2} dashed />}
      {detections.map((detection, index) => (
        <Outline key={index} box={detection.box} color={photoTag(detection.severity).background} width={3} />
      ))}
    </svg>
  );
}

/** Two strokes: a white keyline under the colour, because rust and timber are warm too. */
function Outline({ box, color, width, dashed }: { box: Box; color: string; width: number; dashed?: boolean }) {
  const [x1, y1, x2, y2] = box;
  const shape = { x: x1, y: y1, width: x2 - x1, height: y2 - y1, fill: "none", vectorEffect: "non-scaling-stroke" };
  return (
    <>
      <rect {...shape} stroke="#fff" strokeWidth={width + 3} />
      <rect {...shape} stroke={color} strokeWidth={width} strokeDasharray={dashed ? "10 5" : undefined} />
    </>
  );
}

/** Labels are HTML so they keep their size whatever the size of the photo, and stay inside the frame. */
function Labels({ detections, region }: { detections: FigureDetection[]; region: Region }) {
  const layer = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<LabelPosition[] | null>(null);

  useLayoutEffect(() => {
    const element = layer.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const frame = { width: element.clientWidth, height: element.clientHeight };
      if (!frame.width) return;
      const items = detections.map(({ box: [x1, y1, x2, y2] }, index) => {
        const label = element.children[index] as HTMLElement;
        return {
          box: {
            x: ((x1 - region.x) / region.width) * frame.width,
            y: ((y1 - region.y) / region.height) * frame.height,
            width: ((x2 - x1) / region.width) * frame.width,
            height: ((y2 - y1) / region.height) * frame.height,
          },
          label: { width: label.offsetWidth, height: label.offsetHeight },
        };
      });
      setPositions(placeLabels(frame, items));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [detections, region]);

  return (
    <div ref={layer} className="absolute inset-0">
      {detections.map((detection, index) => (
        <span
          key={index}
          data-detection-label=""
          className="absolute left-0 top-0 max-w-full truncate px-1.5 py-0.5 text-sm font-semibold tabular-nums"
          style={{
            ...photoTag(detection.severity),
            ...(positions?.[index] ?? { visibility: "hidden" }),
          }}
        >
          {detection.displayName} {percent(detection.confidence)}
        </span>
      ))}
    </div>
  );
}

function ReadingLine() {
  return (
    <div className="absolute inset-0 animate-scan motion-reduce:hidden" aria-hidden="true">
      <div className="h-0.5 bg-white shadow-[0_0_0_1px_rgb(var(--photo-low))]" />
    </div>
  );
}
