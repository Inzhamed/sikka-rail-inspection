import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useResource } from "@/app/resource";
import { api } from "@/lib/api/endpoints";
import type { ReportCreate } from "@/lib/api/types";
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
