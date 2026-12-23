import type { PhotoOrigin } from "@/features/inspect/photo-origin";

/** Longest side the server gives to the models (WORKING_SIDE in backend/app/inference/photo.py). */
export const MAX_SIDE = 2400;
const QUALITY = 0.92;

export interface PreparedPhoto {
  file: File;
  origin: PhotoOrigin;
  /** Width and height as shown, or null when the browser cannot tell. */
  size: [number, number] | null;
}

/** The size that fits MAX_SIDE, or null when the photo already does. */
export function smallerSize(width: number, height: number): [number, number] | null {
  const scale = MAX_SIDE / Math.max(width, height);
  return scale < 1 ? [Math.round(width * scale), Math.round(height * scale)] : null;
}

/** The file has the name of a photo and no picture inside. */
export class NotAPhoto extends Error {}

/**
 * Makes a large photo smaller before it is sent. The server would do the same first, so results stay the same, but a
 * phone photo of 8 MB takes half a minute on a slow connection. Small photos are sent as they are.
 *
 * The browser turns the photo upright while drawing it. The copy has no EXIF data, so no place or camera either.
 */
export async function preparePhoto(file: File): Promise<Omit<PreparedPhoto, "origin">> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    if (!image.decode) return { file, size: null };
    await image.decode().catch(() => {
      throw new NotAPhoto();
    });
    const { naturalWidth: width, naturalHeight: height } = image;
    const size = smallerSize(width, height);
    if (!size) return { file, size: [width, height] };

    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = size;
    const context = canvas.getContext("2d")!;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, ...size);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob) return { file, size: [width, height] };
    const name = `${file.name.replace(/\.\w+$/, "")}.jpg`;
    return { file: new File([blob], name, { type: blob.type }), size };
  } finally {
    URL.revokeObjectURL(url);
  }
}
