import type { Box } from "@/lib/api/types";

export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const FULL_PHOTO: Region = { x: 0, y: 0, width: 1, height: 1 };

/** A box after the photo has been turned 90 degrees clockwise. */
export const turnClockwise = ([x1, y1, x2, y2]: Box): Box => [1 - y2, x1, 1 - y1, x2];

/**
 * A square of the photo around a box, with a margin on each side as a share of the box's longer side.
 *
 * The square slides to stay inside the photo. When it is larger than the photo, it is centred and sticks out, so the
 * whole box is always visible. The result is in fractions of the photo, like the box.
 */
export function closeUpRegion(box: Box, [photoWidth, photoHeight]: readonly [number, number], margin = 0.4): Region {
  const [x1, y1, x2, y2] = box;
  const side = Math.max((x2 - x1) * photoWidth, (y2 - y1) * photoHeight) * (1 + 2 * margin);
  const width = side / photoWidth;
  const height = side / photoHeight;
  const place = (centre: number, size: number) =>
    size >= 1 ? (1 - size) / 2 : Math.min(Math.max(centre - size / 2, 0), 1 - size);
  return { x: place((x1 + x2) / 2, width), y: place((y1 + y2) / 2, height), width, height };
}

/** How much of the smaller box lies in the other one, from 0 to 1. */
export function overlap(a: Box, b: Box): number {
  const width = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const height = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (width <= 0 || height <= 0) return 0;
  const area = ([x1, y1, x2, y2]: Box) => (x2 - x1) * (y2 - y1);
  return (width * height) / Math.min(area(a), area(b));
}

interface Crop {
  /** Width and height of the whole photo. */
  imageSize: readonly [number, number];
  /** Null for the whole photo. */
  railBox: Box | null;
  rotated: boolean;
}

/** Width divided by height of the rail crop, after it was turned. */
export function cropAspect({ imageSize: [width, height], railBox, rotated }: Crop): number {
  const [x1, y1, x2, y2] = railBox ?? [0, 0, 1, 1];
  const aspect = ((x2 - x1) * width) / ((y2 - y1) * height);
  return rotated ? 1 / aspect : aspect;
}

/** Where a box is in the photo, in words, for people who cannot see it. */
export function describePosition([x1, y1, x2, y2]: Box): string {
  if ((x2 - x1) * (y2 - y1) > 0.6) return "most of the photo";
  const third = (value: number, names: [string, string, string]) => names[value < 1 / 3 ? 0 : value < 2 / 3 ? 1 : 2];
  const vertical = third((y1 + y2) / 2, ["top", "middle", "bottom"]);
  const horizontal = third((x1 + x2) / 2, ["left", "centre", "right"]);
  return vertical === "middle" && horizontal === "centre" ? "the centre" : `the ${vertical} ${horizontal}`;
}

interface Size {
  width: number;
  height: number;
}

export interface LabelPosition {
  left: number;
  top: number;
}

/**
 * Pixel positions for the labels of boxes: above the box when there is room, otherwise inside it, never outside the
 * frame and never on top of each other.
 */
export function placeLabels(frame: Size, items: { box: Region; label: Size }[], gap = 2): LabelPosition[] {
  const placed: (LabelPosition & Size)[] = [];
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), Math.max(max, 0));

  for (const { box, label } of items) {
    const left = clamp(box.x, frame.width - label.width);
    let top = clamp(box.y - label.height - gap, frame.height - label.height);
    // Move down past labels already there. At most one move per label, so this always ends.
    for (let i = 0; i < placed.length; i++) {
      const hit = placed.find(
        (other) =>
          left < other.left + other.width &&
          left + label.width > other.left &&
          top < other.top + other.height &&
          top + label.height > other.top,
      );
      if (!hit) break;
      top = clamp(hit.top + hit.height + gap, frame.height - label.height);
    }
    placed.push({ left, top, ...label });
  }
  return placed.map(({ left, top }) => ({ left, top }));
}
