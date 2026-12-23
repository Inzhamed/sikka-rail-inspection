import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEnsureReady } from "@/app/services";
import { api } from "@/lib/api/endpoints";
import { useUnsaved, type PhotoKey } from "@/features/inspect/unsaved";
import type { Analysis, DefectLocation, MissedType, RailCropMode } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";
import { fetchSamplePhoto, fetchSamples, type Sample } from "@/lib/stored";

/** The test photos with their stored results. They ship with the site, so they never wait for the server. */
export const useSamples = () =>
  useQuery({ queryKey: queryKeys.samples, queryFn: ({ signal }) => fetchSamples(signal), staleTime: Infinity });

/** A photo from the visitor's device, or a sample to run again on the server. */
export type Photo = File | Sample;

export const keyOf = (photo: Photo): PhotoKey => (photo instanceof File ? photo : photo.id);

export interface AnalysisRequest {
  photo: Photo;
  railCrop: RailCropMode;
  /** It goes on when the page is left, and the page can wait for it again. */
  answer: Promise<Analysis>;
}

/** What the server found in a photo, and how it was asked to crop it. */
export interface LiveResult {
  photo: Photo;
  railCrop: RailCropMode;
  analysis: Analysis;
}

/**
 * Downloading a sample is part of the action, so a failed download is reported like any other failure. Then waits for
 * the server, and for a demo that is still starting.
 */
function useRunAnalysis() {
  const ensureReady = useEnsureReady();
  return async (photo: Photo, railCrop: RailCropMode) => {
    const file = photo instanceof File ? photo : await fetchSamplePhoto(photo);
    await ensureReady();
    return api.analyze(file, railCrop);
  };
}

/** Inspect a photo. Nothing is saved yet: the server forgets the analysis after an hour. */
export function useAnalyze() {
  const run = useRunAnalysis();
  const mutation = useMutation({ mutationFn: ({ answer }: AnalysisRequest) => answer });
  return {
    ...mutation,
    start: (photo: Photo, railCrop: RailCropMode) => mutation.mutate({ photo, railCrop, answer: run(photo, railCrop) }),
  };
}

interface SaveFinding {
  /** A live analysis, or a sample whose stored result is on screen: that one is inspected first, then saved. */
  finding: Analysis | Sample;
  location: DefectLocation;
  description: string;
  /** Which of the detections to save. Each becomes a defect. */
  detections: number[];
  /** Damage that a person sees and the model did not find. */
  missed: MissedType[];
  photoTakenAt: string | null;
}

/** The photo is only used here, to forget what was typed about it once it is saved. */
type SaveRequest = SaveFinding & { photo: PhotoKey };

/**
 * Save findings, each as a defect. The answer is the most urgent one.
 * Safe to repeat: what the server already made from this photo is not made again.
 */
export function useSaveFinding() {
  const queryClient = useQueryClient();
  const ensureReady = useEnsureReady();
  const run = useRunAnalysis();
  const unsaved = useUnsaved();
  return useMutation({
    mutationFn: async ({ finding, location, description, detections, missed, photoTakenAt }: SaveRequest) => {
      await ensureReady();
      const { id: analysisId } = "photoId" in finding ? finding : await run(finding, "auto");
      return api.createDefect({
        ...{ analysisId, location, description, detections, missed, photoTakenAt },
        source: "web",
      });
    },
    // Also when the page was left while it was being saved.
    onSuccess: (defect, { photo }) => {
      unsaved.forget(photo);
      queryClient.setQueryData(queryKeys.defect(defect.id), defect);
      void queryClient.invalidateQueries({ queryKey: queryKeys.defectLists });
    },
  });
}
