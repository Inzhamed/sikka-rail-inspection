/** Where and when a photo was taken, as the camera wrote it into the file. */
export interface PhotoOrigin {
  place: { lat: number; lng: number } | null;
  /** ISO date and time. */
  takenAt: string | null;
}

export const UNKNOWN_ORIGIN: PhotoOrigin = { place: null, takenAt: null };

/** The data is in one of the first blocks of the file, and a block has at most 64 KB. */
const HEAD_BYTES = 256 * 1024;
/** A camera whose clock was never set starts in 1970, 1980 or 2000. The server has the same limit. */
export const OLDEST_PHOTO = Date.UTC(2001, 0, 1);

const TAG = {
  exif: 0x8769,
  gps: 0x8825,
  takenAt: 0x9003,
  offset: 0x9011,
  latRef: 1,
  lat: 2,
  lngRef: 3,
  lng: 4,
};
const ASCII = 2;
const RATIONAL = 5;

/**
 * Reads the EXIF data of a JPEG, which is what cameras and phones write. It has to be the original file: a copy made
 * smaller has lost it, and the server drops it. Whatever is missing, damaged or impossible is unknown, never an error.
 */
export async function readPhotoOrigin(file: Blob): Promise<PhotoOrigin> {
  const head = await file.slice(0, HEAD_BYTES).arrayBuffer();
  const tiff = unlessDamaged(() => findExif(new DataView(head)));
  if (!tiff) return UNKNOWN_ORIGIN;
  return { place: unlessDamaged(() => readPlace(tiff)), takenAt: unlessDamaged(() => readTakenAt(tiff)) };
}

/** Reading past the end of the data throws. */
function unlessDamaged<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

const textAt = (data: DataView, at: number, length: number) =>
  String.fromCharCode(...new Uint8Array(data.buffer, data.byteOffset + at, length));

/** A JPEG is a row of blocks: FF, a type, and a length that counts itself. */
function findExif(jpeg: DataView): DataView | null {
  if (jpeg.getUint16(0) !== 0xffd8) return null;
  for (let at = 2; at + 4 <= jpeg.byteLength; at += 2 + jpeg.getUint16(at + 2)) {
    const marker = jpeg.getUint16(at);
    // The picture itself starts here, or this is not a block.
    if (marker === 0xffda || marker < 0xff00) return null;
    if (marker === 0xffe1 && textAt(jpeg, at + 4, 6) === "Exif\0\0") {
      return new DataView(jpeg.buffer, jpeg.byteOffset + at + 10, jpeg.getUint16(at + 2) - 8);
    }
  }
  return null;
}

type Entries = Map<number, { type: number; count: number; at: number }>;

const isLittleEndian = (tiff: DataView) => tiff.getUint16(0) === 0x4949;

/** The entries of one directory. A value of up to four bytes is in the entry, a longer one is where the entry says. */
function readDirectory(tiff: DataView, start: number): Entries {
  const little = isLittleEndian(tiff);
  const entries: Entries = new Map();
  for (let index = 0; index < tiff.getUint16(start, little); index++) {
    const at = start + 2 + index * 12;
    const type = tiff.getUint16(at + 2, little);
    const count = tiff.getUint32(at + 4, little);
    const isInside = type === ASCII ? count <= 4 : type !== RATIONAL;
    entries.set(tiff.getUint16(at, little), { type, count, at: isInside ? at + 8 : tiff.getUint32(at + 8, little) });
  }
  return entries;
}

/** The directory that an entry of the first one leads to. */
function openDirectory(tiff: DataView, tag: number): Entries {
  const little = isLittleEndian(tiff);
  const link = readDirectory(tiff, tiff.getUint32(4, little)).get(tag);
  return link ? readDirectory(tiff, tiff.getUint32(link.at, little)) : new Map();
}

function readText(tiff: DataView, entries: Entries, tag: number): string {
  const entry = entries.get(tag);
  return entry?.type === ASCII ? textAt(tiff, entry.at, entry.count).split("\0")[0].trim() : "";
}

/** Degrees, minutes and seconds, each a fraction, and the side of the equator or of Greenwich. */
function readDegrees(tiff: DataView, entries: Entries, tag: number, side: string, sides: string): number {
  const entry = entries.get(tag);
  // Without its side it could be the wrong one, and Greenwich runs through Algeria.
  if (entry?.type !== RATIONAL || entry.count !== 3 || side.length !== 1 || !sides.includes(side)) return NaN;
  const little = isLittleEndian(tiff);
  const [degrees, minutes, seconds] = [0, 8, 16].map(
    (offset) => tiff.getUint32(entry.at + offset, little) / tiff.getUint32(entry.at + offset + 4, little),
  );
  // Some cameras write no seconds as 0/0.
  const value = degrees + minutes / 60 + (Number.isNaN(seconds) ? 0 : seconds) / 3600;
  return side === sides[1] ? -value : value;
}

function readPlace(tiff: DataView): PhotoOrigin["place"] {
  const gps = openDirectory(tiff, TAG.gps);
  const lat = readDegrees(tiff, gps, TAG.lat, readText(tiff, gps, TAG.latRef), "NS");
  const lng = readDegrees(tiff, gps, TAG.lng, readText(tiff, gps, TAG.lngRef), "EW");
  // Zero for both is what a camera writes before it knows where it is.
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || (lat === 0 && lng === 0)) return null;
  // A step of the fifth decimal is a metre, as on the map.
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

function readTakenAt(tiff: DataView): string | null {
  const exif = openDirectory(tiff, TAG.exif);
  // "2026:12:20 14:05:09"
  const parts = /^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)$/.exec(readText(tiff, exif, TAG.takenAt));
  if (!parts) return null;
  const [, year, month, day, time] = parts;
  const offset = /^[+-]\d\d:\d\d$/.exec(readText(tiff, exif, TAG.offset))?.[0] ?? "";
  // Without an offset it is the time on the camera, which is read as the time here.
  const moment = Date.parse(`${year}-${month}-${day}T${time}${offset}`);
  return moment >= OLDEST_PHOTO && moment <= Date.now() ? new Date(moment).toISOString() : null;
}
