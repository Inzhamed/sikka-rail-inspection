/**
 * The pass of a RailStrip: a reading line crosses every frame once, at constant speed along the rail.
 *
 * On screen the line moves to its resting place, the strip then slides under it, and the line finishes when the strip
 * has nothing left to slide. That way every frame is read, and there is never an empty gap at either end.
 */
export const PASS_DURATION = 4_600;

/** Where the line rests while the strip moves, as a share of the visible width. */
const LINE_AT = 0.38;

export interface PassPosition {
  /** scrollLeft of the strip. */
  scroll: number;
  /** Position of the line inside the visible part. */
  line: number;
  /** Position of the line along the whole strip. What is left of it has been read. */
  read: number;
}

export function passPosition(elapsed: number, stripWidth: number, visibleWidth: number): PassPosition {
  const read = Math.min(elapsed / PASS_DURATION, 1) * stripWidth;
  const maxScroll = Math.max(stripWidth - visibleWidth, 0);
  const scroll = Math.min(Math.max(read - LINE_AT * visibleWidth, 0), maxScroll);
  return { scroll, line: read - scroll, read };
}
