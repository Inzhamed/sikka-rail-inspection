/**
 * Follows a server that sleeps when nobody uses it and needs about a minute to start.
 *
 *   checking   first seconds, no answer yet; show nothing
 *   waking     no answer after 2 s; say that it is starting
 *   ready      it answered
 *   offline    no answer for 2 minutes; offer to retry
 */
import { ApiError } from "@/lib/api/error";
import { createStore, waitFor, type Store } from "@/lib/store";

export type ServerStatus = "checking" | "waking" | "ready" | "offline";

export interface ServerState {
  status: ServerStatus;
  /** When the current wait started (ms since epoch), for "42 seconds so far". Null when not waiting. */
  waitingSince: number | null;
}

export interface ServerMonitor extends Store<ServerState> {
  /** Ask the server if it is there. Does nothing while a check is running. */
  check: () => void;
  /** Resolves when the server answers. Rejects with a network ApiError when it is given up on. */
  whenReady: (signal?: AbortSignal) => Promise<void>;
  stop: () => void;
}

/** Before the first answer. */
export const NOT_ASKED: ServerState = { status: "checking", waitingSince: null };

const WAKING_AFTER = 2_000;
const POLL_EVERY = 3_000;
const OFFLINE_AFTER = 120_000;

export function createServerMonitor(probe: (signal: AbortSignal) => Promise<unknown>): ServerMonitor {
  const store = createStore<ServerState>(NOT_ASKED);
  let running: AbortController | null = null;

  const finish = (status: "ready" | "offline") => {
    running?.abort();
    running = null;
    store.set({ status, waitingSince: null });
  };

  async function poll(signal: AbortSignal) {
    while (!signal.aborted) {
      try {
        await probe(signal);
        if (!signal.aborted) finish("ready");
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, POLL_EVERY));
      }
    }
  }

  function check() {
    if (running) return;
    const controller = (running = new AbortController());
    const waitingSince = Date.now();
    // A server that was ready stays "ready" for these 2 seconds, so one lost request does not flicker the page.
    const { status } = store.get();
    store.set({ status: status === "offline" ? "waking" : status, waitingSince });
    const timers = [
      setTimeout(() => store.set({ status: "waking", waitingSince }), WAKING_AFTER),
      setTimeout(() => finish("offline"), OFFLINE_AFTER),
    ];
    controller.signal.addEventListener("abort", () => timers.forEach(clearTimeout), { once: true });
    void poll(controller.signal);
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    check,
    whenReady: (signal) =>
      waitFor(
        store,
        ({ status, waitingSince }) => {
          if (status === "offline") throw new ApiError({ kind: "network" });
          return status === "ready" && waitingSince === null ? true : undefined;
        },
        signal,
      ).then(() => undefined),
    stop: () => {
      running?.abort();
      running = null;
    },
  };
}
