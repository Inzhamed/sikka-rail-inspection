import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useResource } from "@/app/resource";
import { api } from "@/lib/api/endpoints";
import { isConflict } from "@/lib/api/error";
import type { Report, ReportCreate, ReportUpdate } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";

/** Newest first. */
export const useReports = () =>
  useResource({
    queryKey: queryKeys.reports,
    fetch: api.reports,
    stored: (snapshot) => [...snapshot.reports].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  });

export function useCreateReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ReportCreate) => api.createReport(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.reports });
      // Filing a report can resolve the defect.
      void queryClient.invalidateQueries({ queryKey: queryKeys.defects });
    },
  });
}

/** Correct what a report says. After a conflict, the latest version is in the cache before the error is shown. */
export function useCorrectReport(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: ReportUpdate) => api.correctReport(id, changes),
    onSuccess: async (corrected) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.reports });
      queryClient.setQueryData<Report[]>(queryKeys.reports, (reports) =>
        reports?.map((report) => (report.id === id ? corrected : report)),
      );
    },
    onError: (error) =>
      isConflict(error) ? queryClient.invalidateQueries({ queryKey: queryKeys.reports }) : undefined,
  });
}
