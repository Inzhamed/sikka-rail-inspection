import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { Link } from "react-router";
import { turnClockwise } from "@/lib/boxes";
import { useReducedMotion } from "@/lib/motion";
import { SeverityMark } from "@/components/severity-mark";
import { photoTag } from "@/lib/severity";
import type { StripFrame } from "@/lib/strip-frames";
import { PASS_DURATION, passPosition } from "@/lib/strip-pass";
import { cn } from "@/lib/utils";

interface RailStripProps {
  frames: StripFrame[];
  /** Name of the whole strip for screen readers. */
  label: string;
  /** Makes each frame a link. */
  to?: (id: string) => string;
  /** Makes each frame a button. */
  onSelect?: (id: string) => void;
  selectedId?: string | null;
  /** Play the 4.6 s pass once, when the strip first comes into view. Off: everything is shown at once. */
  play?: boolean;
  /** Set the height of the frames here: "h-40 md:h-56". Widths follow. */
  className?: string;
}

/** How much of a frame the line has crossed, 0 to 1. Its boxes are drawn up to there. */
const READ = "--read";

/**
 * A length of rail made of photos. A reading line crosses it once and draws what the model found as it passes. Then it can be dragged, scrolled, or walked through with Tab and the arrow keys.
 */
export function RailStrip({ frames, label, to, onSelect, selectedId, play = true, className }: RailStripProps) {
  const reducedMotion = useReducedMotion();
  const scroller = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const [played, setPlayed] = useState(!play);
  const [readCount, setReadCount] = useState(0);
  const running = !played && !reducedMotion && frames.length > 0;
  const drag = useDragToScroll(scroller);

  useEffect(() => {
    const element = scroller.current;
    if (!running || !element) return;
    let request = 0;
    let start: number | null = null;
    const items = Array.from(element.querySelectorAll<HTMLElement>("[data-frame]"));

    const step = (now: number) => {
      start ??= now;
      // Read everything first, then write, so the browser lays the strip out once per step.
      const edges = items.map((item) => ({ left: item.offsetLeft, width: item.offsetWidth }));
      const { scroll, line: x, read } = passPosition(now - start, element.scrollWidth, element.clientWidth);
      element.scrollLeft = scroll;
      if (line.current) line.current.style.transform = `translateX(${x}px)`;
      const shares = edges.map(({ left, width }) => Math.min(Math.max((read - left) / width, 0), 1));
      shares.forEach((share, index) => items[index].style.setProperty(READ, share.toFixed(3)));
      setReadCount(shares.filter((share) => share === 1).length);
      if (now - start < PASS_DURATION) request = requestAnimationFrame(step);
      else setPlayed(true);
    };

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      request = requestAnimationFrame(step);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(request);
      items.forEach((item) => item.style.removeProperty(READ));
    };
  }, [running]);

  /** The visitor took over: show everything and stop moving. */
  const finish = () => running && setPlayed(true);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const items = Array.from(scroller.current!.querySelectorAll<HTMLElement>("[data-frame]"));
    const next = items[items.indexOf(event.target as HTMLElement) + step];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <div role="group" aria-label={label} className={cn("relative h-40 overflow-hidden", className)}>
      <div
        ref={scroller}
        className={cn("scrollbar-none flex h-full overflow-x-auto overscroll-x-contain", drag.className)}
        onKeyDown={onKeyDown}
        onFocus={finish}
        onWheel={finish}
        onTouchStart={finish}
        {...drag.handlers}
        onPointerDown={(event) => {
          finish();
          drag.handlers.onPointerDown(event);
        }}
      >
        {frames.map((frame, index) => (
          <Frame
            key={frame.id}
            frame={frame}
            read={!running || index < readCount}
            selected={frame.id === selectedId}
            to={to?.(frame.id)}
            onSelect={onSelect && (() => onSelect(frame.id))}
          />
        ))}
      </div>
      {running && (
        <div
          ref={line}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-0.5 bg-white shadow-[0_0_0_1px_rgb(var(--photo-low))]"
        />
      )}
    </div>
  );
}

interface FrameProps {
  frame: StripFrame;
  read: boolean;
  selected: boolean;
  to?: string;
  onSelect?: () => void;
}

function Frame({ frame, read, selected, to, onSelect }: FrameProps) {
  const [photoWidth, photoHeight] = frame.imageSize;
  const ratio = frame.turned ? photoHeight / photoWidth : photoWidth / photoHeight;
  // Turned by 90 degrees, the photo's height runs along the frame's width, so the sizes swap.
  const photoStyle: CSSProperties = frame.turned
    ? { width: `${100 / ratio}%`, height: `${100 * ratio}%`, transform: "translate(-50%, -50%) rotate(90deg)" }
    : { width: "100%", height: "100%", transform: "translate(-50%, -50%)" };
  const shared = {
    "data-frame": "",
    "aria-label": frame.label,
    draggable: false,
    className:
      "relative block h-full shrink-0 overflow-hidden bg-muted focus-visible:z-10 focus-visible:outline-offset-[-4px] focus-visible:outline-white focus-visible:shadow-[inset_0_0_0_2px_rgb(var(--photo-low))]",
    style: { aspectRatio: ratio },
  };
  const content = (
    <>
      <picture>
        {frame.largeSrc && <source media="(min-width: 768px)" srcSet={frame.largeSrc} />}
        <img
          src={frame.src}
          alt=""
          draggable={false}
          decoding="async"
          className="absolute left-1/2 top-1/2 max-w-none"
          style={photoStyle}
        />
      </picture>
      <svg
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute inset-0 size-full"
        style={read ? undefined : { clipPath: `inset(0 calc(100% - var(${READ}, 0) * 100%) 0 0)` }}
      >
        {frame.detections.map(({ box, severity }, index) => {
          const [x1, y1, x2, y2] = frame.turned ? turnClockwise(box) : box;
          const shape = { x: x1, y: y1, width: x2 - x1, height: y2 - y1, fill: "none" };
          return (
            <g key={index}>
              <rect {...shape} vectorEffect="non-scaling-stroke" stroke="#fff" strokeWidth="5" />
              <rect
                {...shape}
                vectorEffect="non-scaling-stroke"
                stroke={photoTag(severity).background}
                strokeWidth="2.5"
              />
            </g>
          );
        })}
      </svg>
      <span
        data-read={read}
        aria-hidden="true"
        className={cn(
          "absolute bottom-0 left-0 flex max-w-full items-center gap-1.5 bg-card px-2 py-1 text-sm font-semibold text-foreground",
          !read && "invisible",
        )}
      >
        {frame.severity && <SeverityMark mark={frame.severity} size={12} />}
        <span className="truncate">{frame.caption}</span>
      </span>
      {selected && (
        <span aria-hidden="true" className="absolute inset-0 border-4 border-primary shadow-[inset_0_0_0_2px_#fff]" />
      )}
    </>
  );

  if (to) {
    return (
      <Link to={to} {...shared} aria-current={selected || undefined}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onSelect} {...shared} aria-pressed={selected}>
      {content}
    </button>
  );
}

const DRAG_THRESHOLD = 6;

/** Drag with a mouse. Touch screens already scroll by themselves. */
function useDragToScroll(scroller: React.RefObject<HTMLDivElement>) {
  const start = useRef<{ x: number; scroll: number } | null>(null);
  const moved = useRef(false);
  const [dragging, setDragging] = useState(false);

  const stop = () => {
    start.current = null;
    setDragging(false);
  };

  return {
    className: dragging ? "cursor-grabbing" : "cursor-grab",
    handlers: {
      onPointerDown: (event: PointerEvent) => {
        moved.current = false;
        if (event.pointerType !== "mouse" || event.button !== 0) return;
        start.current = { x: event.clientX, scroll: scroller.current!.scrollLeft };
      },
      onPointerMove: (event: PointerEvent) => {
        if (!start.current) return;
        const distance = event.clientX - start.current.x;
        if (!moved.current && Math.abs(distance) < DRAG_THRESHOLD) return;
        if (!moved.current) {
          moved.current = true;
          setDragging(true);
          // Keeps the drag going when the pointer leaves the strip.
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        scroller.current!.scrollLeft = start.current.scroll - distance;
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      // Letting go after a drag is not a click on the frame under the pointer.
      onClickCapture: (event: React.MouseEvent) => {
        if (!moved.current) return;
        moved.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
    },
  };
}
