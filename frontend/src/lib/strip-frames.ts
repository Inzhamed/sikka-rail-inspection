import type { Detection, InspectionResult, Severity } from "@/lib/api/types";
import { sampleUrl } from "@/lib/images";
import type { Sample } from "@/lib/stored";

export interface StripFrame {
  id: string;
  src: string;
  /** A sharper file for wide screens, where frames are taller than the thumbnail. */
  largeSrc?: string;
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

/** The parts of a sample that pictures of it need. The landing page ships these instead of the whole manifest. */
export type SampleSummary = Pick<Sample, "id" | "photo" | "thumbnail" | "title" | "origin" | "location"> & {
  result: Pick<InspectionResult, "imageSize" | "railBox" | "rotated"> & {
    primary: Pick<Detection, "displayName" | "severity"> | null;
    detections: Pick<Detection, "kind" | "severity" | "box">[];
  };
};

/** Turns samples into frames. Grayscale close-ups have an upright rail, field photos one that lies across. */
export function framesFromSamples(
  samples: SampleSummary[],
  label: (title: string) => string,
  { large = false } = {},
): StripFrame[] {
  return samples.map(({ id, photo, thumbnail, title, result, origin }) => ({
    id,
    src: sampleUrl(thumbnail),
    largeSrc: large ? sampleUrl(photo) : undefined,
    label: label(title),
    caption: result.primary?.displayName ?? title,
    severity: result.primary?.severity ?? null,
    detections: result.detections.filter((detection) => detection.kind !== "healthy"),
    imageSize: result.imageSize,
    turned: origin === "test-image",
  }));
}
