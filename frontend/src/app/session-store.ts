/**
 * Who is using the app.
 *
 *   anonymous       nobody
 *   restoring       we know who it is (a stored session, or a demo that is starting) but the server has not confirmed
 *   authenticated   the server confirmed
 *
 * Only a 401 for the current token ends a session. A server that is asleep never does: signing out a demo visitor
 * would lose the defects they saved, because the next demo session is a new identity.
 */
import { ui } from "@/content/ui";
import type { ServerMonitor } from "@/app/server-monitor";
import type { ClientHooks } from "@/lib/api/client";
import { ApiError } from "@/lib/api/error";
import type { api } from "@/lib/api/endpoints";
import type { TokenResponse, User } from "@/lib/api/types";
import { createStore, waitFor, type Store } from "@/lib/store";

export type SessionStatus = "anonymous" | "restoring" | "authenticated";
export type SessionEnd = "signed-out" | "expired" | "demo-disabled";

export interface SessionState {
  status: SessionStatus;
  /** Set while restoring too. A demo that is starting has a placeholder without an id. */
  user: User | null;
  token: string | null;
  /** Why the last session ended, for the sign-in page. */
  ended: SessionEnd | null;
  /** An expired demo was replaced by a new one and the visitor has not been told yet. */
  demoRenewed: boolean;
}

export interface SessionStore extends Store<SessionState> {
  /** Enter the demo now; the server can confirm later. */
  startDemo: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => void;
  /** The visitor has been told about the new demo session. */
  acknowledgeRenewal: () => void;
  /** After the user changed their own name or email. */
  updateUser: (user: User) => void;
  changePassword: (current: string, next: string) => Promise<void>;
  /** Resolves when there is a token to call the API with. */
  whenSignedIn: (signal?: AbortSignal) => Promise<void>;
  onUnauthorized: ClientHooks["onUnauthorized"];
  dispose: () => void;
}

const TOKEN_KEY = "sikka.token";
const USER_KEY = "sikka.user";
const RETRY_AFTER = 3;

const DEMO_STARTING: User = { id: "", name: ui.users.roles.demo, email: "", role: "demo", createdAt: null };
/** A visitor who has not signed in. */
export const NOBODY: SessionState = { status: "anonymous", user: null, token: null, ended: null, demoRenewed: false };

type SessionApi = Pick<typeof api, "me" | "demo" | "login" | "changePassword">;

interface Dependencies {
  api: SessionApi;
  server: ServerMonitor;
  /** Someone else is using the app now, so data loaded for the previous person must go. */
  onIdentityChange: () => void;
}

export function createSessionStore({ api, server, onIdentityChange }: Dependencies): SessionStore {
  const store = createStore<SessionState>(NOBODY);
  /** Demo tokens replaced by a renewal. A late 401 for one of them means "use the new token". */
  const replaced = new Set<string>();
  let confirming = false;
  /** The server asked to wait until then (429). */
  let notBefore = 0;
  let renewing: Promise<string> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const update = (changes: Partial<SessionState>) => store.set({ ...store.get(), ...changes });

  function loadStored() {
    const token = localStorage.getItem(TOKEN_KEY);
    const user = readUser();
    // A demo visitor without a token reloaded the page while the server was still starting.
    const known = token || user?.role === "demo";
    update(known ? { status: "restoring", token, user, ended: null } : NOBODY);
  }

  function adopt({ accessToken, user }: TokenResponse, changes: Partial<SessionState> = {}) {
    localStorage.setItem(TOKEN_KEY, accessToken);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    update({ status: "authenticated", user, token: accessToken, ended: null, ...changes });
    onIdentityChange();
  }

  function end(reason: SessionEnd) {
    clearTimeout(retryTimer);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    update({ ...NOBODY, ended: reason });
    onIdentityChange();
  }

  const isDisabled = (error: unknown) => error instanceof ApiError && (error.status === 403 || error.status === 404);

  /** Ask the server to confirm a restoring session. Runs again whenever the server becomes ready. */
  async function confirm() {
    const { status, token } = store.get();
    if (confirming || status !== "restoring" || server.get().status !== "ready" || Date.now() < notBefore) return;
    confirming = true;
    clearTimeout(retryTimer);
    let retryIn: number | null = null;
    try {
      if (token) {
        const user = await api.me();
        // The visitor may have signed out meanwhile, or a refused demo token may have been renewed.
        if (store.get().status === "restoring") {
          localStorage.setItem(USER_KEY, JSON.stringify(user));
          update({ status: "authenticated", user });
        }
      } else {
        const session = await api.demo();
        if (store.get().status === "restoring") adopt(session);
      }
    } catch (error) {
      if (!token && isDisabled(error)) end("demo-disabled");
      else {
        const asked = error instanceof ApiError ? error.retryAfter : null;
        if (asked) notBefore = Date.now() + asked * 1000;
        retryIn = asked || RETRY_AFTER;
      }
    } finally {
      confirming = false;
    }
    // While the server is away the subscription below takes over; this covers errors from a server that answers.
    if (retryIn !== null && store.get().status === "restoring") {
      retryTimer = setTimeout(() => void confirm(), retryIn * 1000);
    }
  }

  async function onUnauthorized(refused: string): Promise<string | null> {
    const { token, user } = store.get();
    // A late answer for an earlier session says nothing about this one.
    if (refused !== token) return replaced.has(refused) ? token : null;
    if (user?.role !== "demo") {
      end("expired");
      return null;
    }
    renewing ??= api
      .demo()
      .then((session) => {
        replaced.add(refused);
        adopt(session, { demoRenewed: true });
        return session.accessToken;
      })
      .finally(() => (renewing = null));
    try {
      return await renewing;
    } catch (error) {
      if (!isDisabled(error)) throw error;
      end("demo-disabled");
      return null;
    }
  }

  async function signIn(email: string, password: string) {
    adopt(await api.login(email, password));
  }

  // Another tab signed in or out.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== TOKEN_KEY && event.key !== null) return;
    if (localStorage.getItem(TOKEN_KEY) === store.get().token) return;
    loadStored();
    onIdentityChange();
    void confirm();
  };
  window.addEventListener("storage", onStorage);

  loadStored();
  const unsubscribe = server.subscribe(() => void confirm());

  return {
    get: store.get,
    subscribe: store.subscribe,
    startDemo: () => {
      if (store.get().user) return;
      localStorage.setItem(USER_KEY, JSON.stringify(DEMO_STARTING));
      update({ status: "restoring", user: DEMO_STARTING, token: null, ended: null });
      if (server.get().status !== "ready") server.check();
      void confirm();
    },
    signIn,
    signOut: () => end("signed-out"),
    acknowledgeRenewal: () => update({ demoRenewed: false }),
    updateUser: (user) => {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      update({ user });
    },
    changePassword: async (current, next) => {
      await api.changePassword(current, next);
      // The server ends every session after a password change, this one included.
      const email = store.get().user?.email ?? "";
      await signIn(email, next).catch(() => end("expired"));
    },
    whenSignedIn: (signal) =>
      waitFor(
        store,
        ({ status, token }) => {
          if (status === "anonymous") throw new ApiError({ kind: "http", status: 401 });
          return token ? true : undefined;
        },
        signal,
      ).then(() => undefined),
    onUnauthorized,
    dispose: () => {
      clearTimeout(retryTimer);
      window.removeEventListener("storage", onStorage);
      unsubscribe();
    },
  };
}

function readUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? "null");
  } catch {
    return null;
  }
}
