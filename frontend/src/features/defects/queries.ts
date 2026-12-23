import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useResource, type Resource } from "@/app/resource";
import { api } from "@/lib/api/endpoints";
import { isConflict } from "@/lib/api/error";
import type { DefectDetail, DefectPage, DefectQuery, DefectUpdate } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";
import type { DemoSnapshot } from "@/lib/stored";

const POLL_EVERY = 60_000;
/** The most the server returns at once. Lists are filtered in the browser, so ask for everything it gives. */
const PAGE_SIZE = 500;

/** One page of defects, newest first. `data.total` counts the matches on the server, `data.items` may be fewer. */
export const useDefects = (query: DefectQuery = {}): Resource<DefectPage> => {
  const full = { limit: PAGE_SIZE, ...query };
  return useResource({
    queryKey: queryKeys.defectList(full),
    fetch: (signal) => api.defects(full, signal),
    stored: (snapshot) => storedPage(snapshot, full),
    refetchInterval: POLL_EVERY,
  });
};

function storedPage({ defects }: DemoSnapshot, query: DefectQuery): DefectPage {
  const { status, severity, type, limit = PAGE_SIZE, offset = 0 } = query;
  const matches = defects
    .filter((d) => (!status || d.status === status) && (!severity || d.severity === severity))
    .filter((d) => !type || d.type === type)
    .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
  return { items: matches.slice(offset, offset + limit), total: matches.length };
}

/** Everything about one defect. Pass null while nothing is selected. */
export const useDefect = (id: string | null): Resource<DefectDetail> =>
  useResource({
    queryKey: queryKeys.defect(id ?? ""),
    fetch: (signal) => api.defect(id!, signal),
    stored: (snapshot) => snapshot.defects.find((defect) => defect.id === id),
    enabled: id !== null,
  });

/** The other defects from the same photo say what this one is like. Asks for them again when they are opened. */
const forgetSamePhoto = (queryClient: QueryClient, defect: DefectDetail | undefined) =>
  defect?.samePhoto.forEach(({ id }) => void queryClient.invalidateQueries({ queryKey: queryKeys.defect(id) }));

/** Puts the server's latest version of a defect into every cached view. */
function useCacheDefect() {
  const queryClient = useQueryClient();
  return async (detail: DefectDetail) => {
    // A poll that left before the change would put the old version back when it lands.
    await queryClient.cancelQueries({ queryKey: queryKeys.defects });
    queryClient.setQueryData(queryKeys.defect(detail.id), detail);
    queryClient.setQueriesData<DefectPage>(
      { queryKey: queryKeys.defectLists },
      (page) => page && { ...page, items: page.items.map((item) => (item.id === detail.id ? detail : item)) },
    );
    forgetSamePhoto(queryClient, detail);
    // Totals and filtered pages may have changed too.
    void queryClient.invalidateQueries({ queryKey: queryKeys.defectLists });
  };
}

/** Changes to one defect run one after the other, so an earlier answer never overwrites a later one. */
const defectScope = (id: string) => ({ id: `defect-${id}` });

/**
 * Change one defect. Call the hook once per control (status, severity, team), so saving one does not disable the
 * others. Nothing changes on screen until the server agrees.
 */
export function useUpdateDefect(id: string) {
  const queryClient = useQueryClient();
  const cacheDefect = useCacheDefect();
  return useMutation({
    scope: defectScope(id),
    mutationFn: (changes: DefectUpdate) => api.updateDefect(id, changes),
    onSuccess: cacheDefect,
    // A colleague was faster: show what they did, next to the message that says so.
    onError: (error) =>
      isConflict(error) ? queryClient.invalidateQueries({ queryKey: queryKeys.defects }) : undefined,
  });
}

export function useAddNote(id: string) {
  const cacheDefect = useCacheDefect();
  return useMutation({
    scope: defectScope(id),
    mutationFn: (text: string) => api.addNote(id, text),
    onSuccess: cacheDefect,
  });
}

export function useDeleteDefect() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteDefect(id),
    onSuccess: async (_, id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.defects });
      queryClient.setQueriesData<DefectPage>({ queryKey: queryKeys.defectLists }, (page) => {
        const items = page?.items.filter((item) => item.id !== id);
        return page && items && { items, total: page.total - (page.items.length - items.length) };
      });
      forgetSamePhoto(queryClient, queryClient.getQueryData(queryKeys.defect(id)));
      void queryClient.invalidateQueries({ queryKey: queryKeys.defectLists });
      void queryClient.invalidateQueries({ queryKey: queryKeys.reports });
    },
  });
}
