/** The objects that outlive a page: the query cache, the server monitor and the session, wired to the API client. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createServerMonitor, NOT_ASKED, type ServerMonitor, type ServerState } from "@/app/server-monitor";
import { createSessionStore, NOBODY, type SessionState, type SessionStore } from "@/app/session-store";
import { forgetUnsaved } from "@/features/inspect/unsaved";
import { configureClient } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { ApiError, isTransient } from "@/lib/api/error";
import { STATIC_KEY } from "@/lib/query-keys";
import type { Store } from "@/lib/store";

export interface Services {
  queryClient: QueryClient;
  server: ServerMonitor;
  session: SessionStore;
}

const MAX_RETRIES = 2;
const PROBE_TIMEOUT = 10_000;

export function createServices(): Services {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // "always": the browser's idea of being offline is often wrong, and a paused query never shows an error.
        networkMode: "always",
        refetchOnWindowFocus: false,
        staleTime: 10_000,
        retry: (failures, error) => failures < MAX_RETRIES && isTransient(error),
        retryDelay: (attempt, error) =>
          Math.min((error instanceof ApiError && error.retryAfter) || 2 ** attempt, 30) * 1000,
      },
      mutations: { networkMode: "always" },
    },
  });
  const server = createServerMonitor((signal) => api.ready(signal, PROBE_TIMEOUT));
  const session = createSessionStore({
    api,
    server,
    onIdentityChange: () => {
      // Whoever has to sign in again finds their unsaved inspection as it was. Nobody else does.
      const { user, ended } = session.get();
      if (!user && ended !== "expired") forgetUnsaved(queryClient);
      void queryClient.resetQueries({ predicate: (query) => query.queryKey[0] !== STATIC_KEY });
    },
  });
  configureClient({
    getToken: () => session.get().token,
    onUnauthorized: session.onUnauthorized,
    onUnreachable: server.check,
  });
  return { queryClient, server, session };
}

const ServicesContext = createContext<Services | null>(null);

export function ServicesProvider({ services, children }: { services: Services; children: ReactNode }) {
  const { queryClient, server } = services;
  useEffect(() => {
    // Asking also wakes the server up, so it is starting while the visitor reads the landing page.
    server.check();
    window.addEventListener("online", server.check);
    return () => {
      window.removeEventListener("online", server.check);
      server.stop();
    };
  }, [server]);
  return (
    <ServicesContext.Provider value={services}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ServicesContext.Provider>
  );
}

function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error("ServicesProvider is missing");
  return services;
}

/** `prerendered` is what the page in index.html was made with, so React finds what it expects when it takes over. */
const useStore = <T,>(store: Store<T>, prerendered: T): T =>
  useSyncExternalStore(store.subscribe, store.get, () => prerendered);

type SessionActions = Pick<SessionStore, "startDemo" | "signIn" | "signOut" | "updateUser" | "acknowledgeRenewal">;
export type Session = SessionState & SessionActions & { isDemo: boolean };

export function useSession(): Session {
  const { session } = useServices();
  const state = useStore(session, NOBODY);
  return useMemo(
    () => ({
      ...state,
      isDemo: state.user?.role === "demo",
      startDemo: session.startDemo,
      signIn: session.signIn,
      signOut: session.signOut,
      updateUser: session.updateUser,
      acknowledgeRenewal: session.acknowledgeRenewal,
    }),
    [session, state],
  );
}

export function useServer(): ServerState & { retry: () => void } {
  const { server } = useServices();
  const state = useStore(server, NOT_ASKED);
  return useMemo(() => ({ ...state, retry: server.check }), [server, state]);
}

/**
 * Lets an action wait for the server and for a demo that is still starting:
 * `mutationFn: async () => { await ensureReady(); return api.analyze(...) }`
 */
export function useEnsureReady(): (signal?: AbortSignal) => Promise<void> {
  const { server, session } = useServices();
  return useCallback(
    async (signal) => {
      await server.whenReady(signal);
      await session.whenSignedIn(signal);
    },
    [server, session],
  );
}
