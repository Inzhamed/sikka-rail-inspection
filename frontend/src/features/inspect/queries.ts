import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEnsureReady } from "@/app/services";
import { api } from "@/lib/api/endpoints";
import type { Analysis, DefectLocation, MissedType, RailCropMode } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";
import { fetchSamplePhoto, fetchSamples, type Sample } from "@/lib/stored";

/** The test photos with their stored results. They ship with the site, so they never wait for the server. */
export const useSamples = () =>
  useQuery({ queryKey: queryKeys.samples, queryFn: ({ signal }) => fetchSamples(signal), staleTime: Infinity });

/** A photo from the visitor's device, or a sample to run again on the server. */
export type Photo = File | Sample;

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
  return useMutation({
    mutationFn: ({ photo, railCrop }: { photo: Photo; railCrop: RailCropMode }) => run(photo, railCrop),
  });
}

interface SaveFinding {
  /** A live analysis, or a sample whose stored result is on screen: that one is inspected first, then saved. */
  finding: Analysis | Sample;
  location: DefectLocation;
  description: string;
  /** Damage that a person sees and the model did not find. */
  missedType: MissedType | null;
}

/** Save a finding as a defect. Safe to repeat: the server returns the defect it already made from the analysis. */
export function useSaveFinding() {
  const queryClient = useQueryClient();
  const ensureReady = useEnsureReady();
  const run = useRunAnalysis();
  return useMutation({
    mutationFn: async ({ finding, location, description, missedType }: SaveFinding) => {
      await ensureReady();
      const { id: analysisId } = "photoId" in finding ? finding : await run(finding, "auto");
      return api.createDefect({ analysisId, location, description, missedType, source: "web" });
    },
    onSuccess: (defect) => {
      queryClient.setQueryData(queryKeys.defect(defect.id), defect);
      void queryClient.invalidateQueries({ queryKey: queryKeys.defectLists });
    },
  });
}
