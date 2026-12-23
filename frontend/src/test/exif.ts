/** What a camera writes into a photo, for tests. */
export interface CameraData {
  lat?: number;
  lng?: number;
  /** "2026:12:20 14:05:09" */
  takenAt?: string;
  /** "+01:00" */
  offset?: string;
}

const EMPTY_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

/** A copy of a JPEG with EXIF data in it. `raw` replaces the letters N, S, E, W or whole fractions by broken ones. */
export function withExif(
  { lat, lng, takenAt, offset }: CameraData,
  {
    jpeg = EMPTY_JPEG,
    little = false,
    sides,
    seconds = 100,
  }: { jpeg?: Uint8Array; little?: boolean; sides?: [string, string]; seconds?: number } = {},
): Uint8Array<ArrayBuffer> {
  const data = new DataView(new ArrayBuffer(1024));
  let free = 200;
  const text = (at: number, value: string) =>
    [...value, "\0"].forEach((letter, index) => data.setUint8(at + index, letter.charCodeAt(0)));

  const entry = (at: number, tag: number, type: number, count: number) => {
    data.setUint16(at, tag, little);
    data.setUint16(at + 2, type, little);
    data.setUint32(at + 4, count, little);
    return at + 8;
  };
  const far = (at: number, size: number) => {
    data.setUint32(at, free, little);
    free += size;
    return free - size;
  };
  const directory = (start: number, entries: ((at: number) => void)[]) => {
    data.setUint16(start, entries.length, little);
    entries.forEach((write, index) => write(start + 2 + index * 12));
  };
  const link = (tag: number, to: number) => (at: number) => data.setUint32(entry(at, tag, 4, 1), to, little);
  const letters = (tag: number, value: string) => (at: number) => {
    const inside = entry(at, tag, 2, value.length + 1);
    text(value.length < 4 ? inside : far(inside, value.length + 1), value);
  };
  const degrees = (tag: number, value: number) => (at: number) => {
    const start = far(entry(at, tag, 5, 3), 24);
    const minutes = (Math.abs(value) % 1) * 60;
    const parts = [
      Math.floor(Math.abs(value)),
      1,
      Math.floor(minutes),
      1,
      Math.round((minutes % 1) * 60 * 100),
      seconds,
    ];
    parts.forEach((part, index) => data.setUint32(start + index * 4, part, little));
  };

  text(0, little ? "II" : "MM");
  data.setUint16(2, 42, little);
  data.setUint32(4, 8, little);
  directory(8, [link(0x8769, 50), link(0x8825, 100)]);
  directory(50, [...(takenAt ? [letters(0x9003, takenAt)] : []), ...(offset ? [letters(0x9011, offset)] : [])]);
  const [ns, ew] = sides ?? [(lat ?? 0) < 0 ? "S" : "N", (lng ?? 0) < 0 ? "W" : "E"];
  directory(
    100,
    lat === undefined || lng === undefined ? [] : [letters(1, ns), degrees(2, lat), letters(3, ew), degrees(4, lng)],
  );

  const length = 8 + free;
  const block = [0xff, 0xe1, length >> 8, length & 255, ...[..."Exif\0\0"].map((letter) => letter.charCodeAt(0))];
  return new Uint8Array([...jpeg.slice(0, 2), ...block, ...new Uint8Array(data.buffer, 0, free), ...jpeg.slice(2)]);
}
