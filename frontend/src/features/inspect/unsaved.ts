import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useSession } from "@/app/services";
import type { PlaceValues } from "@/components/use-place";
import type { View } from "@/features/inspect/photo-view";
import type { PreparedPhoto } from "@/features/inspect/prepare-photo";
import type { AnalysisRequest, LiveResult } from "@/features/inspect/queries";
import type { MissedType, RailCropMode } from "@/lib/api/types";

/** A photo from the visitor's device, or the id of a test photo. */
export type PhotoKey = File | string;

/** What the page shows. */
interface PageState {
  /** Null for a test photo. */
  upload: PreparedPhoto | null;
  railCrop: RailCropMode;
  view: View;
  focus: number | null;
  isMissed: boolean;
  result: LiveResult | null;
  /** Still on its way, or failed. */
  request: AnalysisRequest | null;
}

/** What was typed, as it was typed. */
export interface FormState {
  place: PlaceValues;
  takenAt: string;
  description: string;
  missed: MissedType[];
  /** Which findings to save, by position. `of` names the result: another inspection can find other things. */
  chosen: { of: string; indexes: number[] } | null;
}

interface Unsaved {
  /** Someone else may sign in next. */
  owner: string;
  photo: PhotoKey;
  page?: PageState;
  form?: FormState;
}

/** The last inspection that was not saved. In memory only: a photo never stays on a device after the tab is closed. */
const kept = new WeakMap<QueryClient, Unsaved>();

export const forgetUnsaved = (queryClient: QueryClient) => void kept.delete(queryClient);

/** Leaving Inspect does not lose the photo, its result or what was typed. They are there when it is opened again. */
export function useUnsaved() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  // A demo that is starting has no id yet, and an expired one gets a new id. Signing out forgets, see services.tsx.
  const owner = user && (user.role === "demo" ? "demo" : user.id);
  return useMemo(
    () => ({
      read: (): Unsaved | null => {
        const unsaved = kept.get(queryClient);
        return unsaved?.owner === owner ? unsaved : null;
      },
      /** The page and its form each keep their part. A part for another photo replaces everything. */
      keep: (photo: PhotoKey, part: Pick<Unsaved, "page" | "form">) => {
        if (!owner) return;
        const unsaved = kept.get(queryClient);
        const isSame = unsaved?.owner === owner && unsaved.photo === photo;
        kept.set(queryClient, { ...(isSame ? unsaved : { owner, photo }), ...part });
      },
      forget: (photo: PhotoKey) => {
        if (kept.get(queryClient)?.photo === photo) forgetUnsaved(queryClient);
      },
    }),
    [queryClient, owner],
  );
}
