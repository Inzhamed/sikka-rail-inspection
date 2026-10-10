import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { endpoints, errorMessage } from "@/lib/api";
import type { Defect, DefectUpdate } from "@/lib/types";

export const useMeta = () => useQuery({ queryKey: ["meta"], queryFn: endpoints.meta, staleTime: Infinity, retry: 3 });

export const useDefects = () =>
  useQuery({ queryKey: ["defects"], queryFn: endpoints.defects, refetchInterval: 60_000 });

export const useReports = () => useQuery({ queryKey: ["reports"], queryFn: endpoints.reports });

/** Replace one defect in the cached list so every view updates at once. */
function useCacheDefect() {
  const queryClient = useQueryClient();
  return (defect: Defect) =>
    queryClient.setQueryData<Defect[]>(["defects"], (current) =>
      current ? current.map((d) => (d.id === defect.id ? defect : d)) : current,
    );
}

export function useUpdateDefect() {
  const cacheDefect = useCacheDefect();
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: DefectUpdate }) => endpoints.updateDefect(id, changes),
    onSuccess: cacheDefect,
    onError: (error) => toast.error(errorMessage(error, "Could not update the defect")),
  });
}

export function useAddNote() {
  const cacheDefect = useCacheDefect();
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) => endpoints.addNote(id, text),
    onSuccess: cacheDefect,
    onError: (error) => toast.error(errorMessage(error, "Could not add the note")),
  });
}

export function useDeleteDefect() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => endpoints.deleteDefect(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["defects"] });
      queryClient.invalidateQueries({ queryKey: ["reports"] });
      toast.success("Defect deleted");
    },
    onError: (error) => toast.error(errorMessage(error, "Could not delete the defect")),
  });
}
