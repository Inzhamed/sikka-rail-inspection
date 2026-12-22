/**
 * Data for a screen, from the server when it is there and from the files stored with the site when it is not.
 * Screens read one shape either way and pass it to <QueryState>.
 */
import { useQuery, type QueryKey } from "@tanstack/react-query";
import { useServer, useSession } from "@/app/services";
import { ApiError } from "@/lib/api/error";
import { queryKeys } from "@/lib/query-keys";
import { fetchDemoSnapshot, type DemoSnapshot } from "@/lib/stored";

export type ResourceState =
  /** Nothing to show yet, an answer is on its way. */
  | "loading"
  /** Nothing to show yet, and the server is still starting. */
  | "waking"
  /** Nothing to show, and it will stay that way until `retry`. */
  | "error"
  /** `data` is set. */
  | "ready";

export interface Resource<T> {
  state: ResourceState;
  data: T | undefined;
  error: unknown;
  /** True when `data` ships with the site instead of coming from the server. Say so on screen. */
  isStored: boolean;
  retry: () => void;
}

const OFFLINE = new ApiError({ kind: "network" });

interface ResourceOptions<T> {
  queryKey: QueryKey;
  fetch: (signal: AbortSignal) => Promise<T>;
  /** Finds the same data in the stored sample records. Only used for demo visitors. */
  stored?: (snapshot: DemoSnapshot) => T | undefined;
  enabled?: boolean;
  refetchInterval?: number;
}

export function useResource<T>(options: ResourceOptions<T>): Resource<T> {
  const { stored, enabled = true } = options;
  const server = useServer();
  const { token, isDemo } = useSession();

  const live = useQuery({
    queryKey: options.queryKey,
    queryFn: ({ signal }) => options.fetch(signal),
    enabled: enabled && server.status === "ready" && token !== null,
    refetchInterval: options.refetchInterval,
  });

  // Staff must never see made-up records, so only demo visitors fall back to the snapshot. An error from a server
  // that is awake is shown as an error.
  const failed = live.isError && server.status === "ready";
  const useSnapshot = enabled && isDemo && stored !== undefined && live.data === undefined && !failed;
  const snapshot = useQuery({
    queryKey: queryKeys.demoSnapshot,
    queryFn: ({ signal }) => fetchDemoSnapshot(signal),
    staleTime: Infinity,
    enabled: useSnapshot,
  });

  const retry = () => {
    if (server.status !== "ready") server.retry();
    if (failed) void live.refetch();
    if (useSnapshot && snapshot.isError) void snapshot.refetch();
  };

  // Deleted or expired since it was loaded: the old copy must not stay on screen.
  const gone = live.error instanceof ApiError && live.error.status === 404;
  if (live.data !== undefined && !gone) return { state: "ready", data: live.data, error: null, isStored: false, retry };
  const fallback = useSnapshot && snapshot.data ? stored(snapshot.data) : undefined;
  if (fallback !== undefined) return { state: "ready", data: fallback, error: null, isStored: true, retry };

  const nothing = { data: undefined, isStored: false, retry };
  if (failed) return { ...nothing, state: "error", error: live.error };
  if (server.status === "offline") return { ...nothing, state: "error", error: OFFLINE };
  if (server.status === "waking") return { ...nothing, state: "waking", error: null };
  return { ...nothing, state: "loading", error: null };
}
