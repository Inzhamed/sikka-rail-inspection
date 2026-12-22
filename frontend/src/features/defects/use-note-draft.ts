import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSession } from "@/app/services";

/** Unfinished notes of the running app. Kept in memory only, and per person: someone else may sign in next. */
const drafts = new WeakMap<QueryClient, Map<string, string>>();

/** The text of a note that has not been added yet. It is still there when the defect is closed and opened again. */
export function useNoteDraft(defectId: string): [text: string, change: (text: string) => void] {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const key = `${user?.id} ${defectId}`;
  const [text, setText] = useState(() => drafts.get(queryClient)?.get(key) ?? "");

  const change = (next: string) => {
    setText(next);
    if (!drafts.has(queryClient)) drafts.set(queryClient, new Map());
    drafts.get(queryClient)!.set(key, next);
  };
  return [text, change];
}
