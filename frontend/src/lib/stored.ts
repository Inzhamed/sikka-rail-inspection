/** Results and records that ship with the site (public/samples/), so the demo works while the server sleeps. */
import type { DefectDetail, DefectLocation, InspectionResult, Report } from "@/lib/api/types";
import { ApiError } from "@/lib/api/error";
import { daysSince, shiftDates } from "@/lib/dates";
import { sampleUrl } from "@/lib/images";

/** One test photo with its stored result: an entry of samples/manifest.json. */
export interface Sample {
  id: string;
  /** Files under samples/, see sampleUrl(). */
  photo: string;
  thumbnail: string;
  title: string;
  origin: "test-image" | "field-photo";
  /** A made-up place on the rail network. */
  location: DefectLocation;
  place: string;
  result: InspectionResult;
}

export interface DemoSnapshot {
  /** When the snapshot was made. Dates are moved so the newest record always looks recent. */
  anchor: string;
  defects: DefectDetail[];
  reports: Report[];
}

async function fetchStatic(path: string, signal?: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(sampleUrl(path), { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError({ kind: "network" });
  }
  // fetch() resolves for a 404 too, and the error page would then be sent to the model as a photo.
  if (!response.ok) throw new ApiError({ kind: "http", status: response.status });
  return response;
}

export const fetchSamples = async (signal?: AbortSignal): Promise<Sample[]> =>
  (await fetchStatic("manifest.json", signal)).json();

export async function fetchDemoSnapshot(signal?: AbortSignal): Promise<DemoSnapshot> {
  const snapshot: DemoSnapshot = await (await fetchStatic("demo.json", signal)).json();
  return shiftDates(snapshot, daysSince(snapshot.anchor));
}

/** The original photo of a sample, to send to the model. */
export async function fetchSamplePhoto(sample: Sample, signal?: AbortSignal): Promise<File> {
  const blob = await (await fetchStatic(sample.photo, signal)).blob();
  return new File([blob], sample.photo, { type: blob.type || "image/jpeg" });
}
