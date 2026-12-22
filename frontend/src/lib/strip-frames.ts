import type { Detection, Severity } from "@/lib/api/types";
import { sampleUrl } from "@/lib/images";
import type { Sample } from "@/lib/stored";

export interface StripFrame {
  id: string;
  src: string;
  /** Name of the link or button, for example "Inspect the test photo: Squat". */
  label: string;
  /** Text on the frame once it has been read. Usually the finding. */
  caption: string;
  severity: Severity | null;
  detections: Pick<Detection, "box" | "severity">[];
  imageSize: readonly [number, number];
  /** Turn the photo so its upright rail lies across. False when the rail already does. */
  turned: boolean;
}

/** Turns samples into frames. Grayscale close-ups have an upright rail, field photos one that lies across. */
export function framesFromSamples(samples: Sample[], label: (title: string) => string): StripFrame[] {
  return samples.map(({ id, thumbnail, title, result, origin }) => ({
    id,
    src: sampleUrl(thumbnail),
    label: label(title),
    caption: result.primary?.displayName ?? title,
    severity: result.primary?.severity ?? null,
    detections: result.detections.filter((detection) => detection.kind !== "healthy"),
    imageSize: result.imageSize,
    turned: origin === "test-image",
  }));
}
