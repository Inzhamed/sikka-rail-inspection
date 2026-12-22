import { useQuery } from "@tanstack/react-query";
import { useServer } from "@/app/services";
import { api } from "@/lib/api/endpoints";
import type { Meta } from "@/lib/api/types";
import { queryKeys } from "@/lib/query-keys";

/** The server's defaults (backend/app/config.py), so text and limits are right before it has answered. */
const DEFAULTS: Meta = {
  version: "",
  demoEnabled: true,
  demoTtlHours: 24,
  demoAnalysesPerHour: 30,
  maxUploadMb: 10,
  confidenceThreshold: 0.25,
  classes: [],
};

export function useMeta(): Meta {
  const { status } = useServer();
  const { data } = useQuery({
    queryKey: queryKeys.meta,
    queryFn: ({ signal }) => api.meta(signal),
    staleTime: Infinity,
    enabled: status === "ready",
  });
  return data ?? DEFAULTS;
}
