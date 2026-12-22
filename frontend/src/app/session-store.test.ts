import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServerMonitor } from "@/app/server-monitor";
import { createSessionStore, type SessionStore } from "@/app/session-store";
import { ApiError } from "@/lib/api/error";
import type { TokenResponse, User } from "@/lib/api/types";
import { demoUser, technician } from "@/test/fixtures";
import { rememberSession } from "@/test/render";

const tokens = (accessToken: string, user: User = demoUser): TokenResponse => ({
  accessToken,
  tokenType: "bearer",
  user,
});
const http = (status: number, retryAfter?: number) => new ApiError({ kind: "http", status, retryAfter });

const api = {
  me: vi.fn<() => Promise<User>>(),
  demo: vi.fn<() => Promise<TokenResponse>>(),
  login: vi.fn<() => Promise<TokenResponse>>(),
};
const probe = vi.fn<() => Promise<unknown>>();
const onIdentityChange = vi.fn();
let session: SessionStore;

/** `awake: false` is a server that has not answered yet. */
async function start({ awake = true } = {}) {
  probe.mockImplementation(() => (awake ? Promise.resolve() : Promise.reject(new Error("asleep"))));
  const server = createServerMonitor(probe);
  session = createSessionStore({ api, server, onIdentityChange });
  server.check();
  await vi.advanceTimersByTimeAsync(0);
  return {
    wake: async () => {
      probe.mockResolvedValue(undefined);
      await vi.advanceTimersByTimeAsync(3_000);
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
});
afterEach(() => {
  session.dispose();
  vi.useRealTimers();
});

describe("restoring a session", () => {
  it("is anonymous without a stored token", async () => {
    await start();
    expect(session.get()).toMatchObject({ status: "anonymous", user: null });
    expect(api.me).not.toHaveBeenCalled();
  });

  it("shows the remembered user while the server sleeps, then confirms", async () => {
    rememberSession(technician);
    api.me.mockResolvedValue({ ...technician, name: "New Name" });
    const { wake } = await start({ awake: false });
    expect(session.get()).toMatchObject({ status: "restoring", user: { name: technician.name } });
    await wake();
    expect(session.get()).toMatchObject({ status: "authenticated", user: { name: "New Name" } });
  });

  it.each([
    ["a network error", new ApiError({ kind: "network" })],
    ["a 503", http(503)],
  ])("keeps the token after %s and tries again", async (_, error) => {
    rememberSession(demoUser, "my-token");
    api.me.mockRejectedValueOnce(error).mockResolvedValue(demoUser);
    await start();
    expect(session.get()).toMatchObject({ status: "restoring", token: "my-token" });
    expect(localStorage.getItem("sikka.token")).toBe("my-token");
    await vi.advanceTimersByTimeAsync(3_000);
    expect(session.get()).toMatchObject({ status: "authenticated", token: "my-token" });
  });
});

describe("a refused token", () => {
  it("ends a staff session", async () => {
    rememberSession(technician, "old");
    api.me.mockResolvedValue(technician);
    await start();
    await expect(session.onUnauthorized("old")).resolves.toBeNull();
    expect(session.get()).toMatchObject({ status: "anonymous", ended: "expired" });
    expect(localStorage.getItem("sikka.token")).toBeNull();
  });

  it("is ignored when it belongs to an earlier session", async () => {
    rememberSession(technician, "new");
    api.me.mockResolvedValue(technician);
    await start();
    await expect(session.onUnauthorized("old")).resolves.toBeNull();
    expect(session.get()).toMatchObject({ status: "authenticated", token: "new" });
  });

  it("replaces a demo once for all calls that were refused together", async () => {
    rememberSession(demoUser, "old");
    api.me.mockResolvedValue(demoUser);
    api.demo.mockResolvedValue(tokens("fresh"));
    await start();
    const answers = await Promise.all([session.onUnauthorized("old"), session.onUnauthorized("old")]);
    expect(answers).toEqual(["fresh", "fresh"]);
    expect(api.demo).toHaveBeenCalledOnce();
    expect(session.get()).toMatchObject({ status: "authenticated", demoRenewed: true });
    // A third call that was still on its way with the old token.
    await expect(session.onUnauthorized("old")).resolves.toBe("fresh");
  });

  it("does not sign a demo visitor out when the server cannot renew right now", async () => {
    rememberSession(demoUser, "old");
    api.me.mockResolvedValue(demoUser);
    api.demo.mockRejectedValue(new ApiError({ kind: "network" }));
    await start();
    await expect(session.onUnauthorized("old")).rejects.toMatchObject({ kind: "network" });
    expect(session.get().user).toEqual(demoUser);
  });
});

describe("the demo", () => {
  it("starts at once and gets its token when the server wakes up", async () => {
    api.demo.mockResolvedValue(tokens("fresh"));
    const { wake } = await start({ awake: false });
    session.startDemo();
    expect(session.get()).toMatchObject({ status: "restoring", user: { role: "demo" }, token: null });
    const signedIn = session.whenSignedIn();
    await wake();
    await expect(signedIn).resolves.toBeUndefined();
    expect(session.get()).toMatchObject({ status: "authenticated", token: "fresh" });
  });

  it("survives a reload while the server is still starting", async () => {
    await start({ awake: false });
    session.startDemo();
    session.dispose();
    api.demo.mockResolvedValue(tokens("fresh"));
    await start();
    expect(session.get()).toMatchObject({ status: "authenticated", token: "fresh" });
  });

  it("never replaces a session that exists", async () => {
    rememberSession(demoUser, "mine");
    api.me.mockRejectedValue(new ApiError({ kind: "network" }));
    await start({ awake: false });
    session.startDemo();
    expect(session.get()).toMatchObject({ token: "mine" });
    expect(api.demo).not.toHaveBeenCalled();
  });

  it("ends with a reason when the server has it switched off", async () => {
    api.demo.mockRejectedValue(http(404));
    await start();
    session.startDemo();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.get()).toMatchObject({ status: "anonymous", ended: "demo-disabled" });
  });

  it("waits as long as a 429 asks", async () => {
    api.demo.mockRejectedValueOnce(http(429, 60)).mockResolvedValue(tokens("fresh"));
    await start();
    session.startDemo();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(api.demo).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(session.get().status).toBe("authenticated");
  });

  it("does not come back after the visitor left while it was starting", async () => {
    let answer: (session: TokenResponse) => void = () => undefined;
    api.demo.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await start();
    session.startDemo();
    session.signOut();
    answer(tokens("fresh"));
    await vi.advanceTimersByTimeAsync(0);
    expect(session.get()).toMatchObject({ status: "anonymous", ended: "signed-out" });
  });
});

it("follows another tab", async () => {
  await start();
  api.me.mockResolvedValue(technician);
  rememberSession(technician, "from-other-tab");
  window.dispatchEvent(new StorageEvent("storage", { key: "sikka.token" }));
  await vi.advanceTimersByTimeAsync(0);
  expect(session.get()).toMatchObject({ status: "authenticated", token: "from-other-tab" });
});

describe("two tabs", () => {
  /** Two stores on one storage. Like a browser, tells the other tab about every single change, as soon as it is made. */
  async function openTwoTabs() {
    const listeners: ((event: StorageEvent) => void)[] = [];
    vi.spyOn(window, "addEventListener").mockImplementation((type: string, listener: unknown) => {
      if (type === "storage") listeners.push(listener as (event: StorageEvent) => void);
    });
    const server = createServerMonitor(() => Promise.resolve());
    const tabs = [0, 1].map(() => createSessionStore({ api, server, onIdentityChange }));
    server.check();
    await vi.advanceTimersByTimeAsync(0);
    let acting = 0;
    for (const change of ["setItem", "removeItem"] as const) {
      const original = Storage.prototype[change] as (...args: string[]) => void;
      vi.spyOn(Storage.prototype, change).mockImplementation(function (this: Storage, ...args: string[]) {
        original.apply(this, args);
        listeners[1 - acting](new StorageEvent("storage", { key: args[0] }));
      });
    }
    session = tabs[0];
    return { tabs, act: (tab: number) => (acting = tab) };
  }

  afterEach(() => vi.restoreAllMocks());

  it("leave the demo together, without starting a new one", async () => {
    rememberSession(demoUser, "mine");
    api.me.mockResolvedValue(demoUser);
    api.demo.mockResolvedValue(tokens("unwanted"));
    const { tabs, act } = await openTwoTabs();
    act(0);
    tabs[0].signOut();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(tabs.map((tab) => tab.get().status)).toEqual(["anonymous", "anonymous"]);
    expect(api.demo).not.toHaveBeenCalled();
    expect(localStorage.getItem("sikka.token")).toBeNull();
    tabs[1].dispose();
  });

  it("sign in together, and the second knows who it is at once", async () => {
    api.me.mockResolvedValue(technician);
    api.login.mockResolvedValue(tokens("staff", technician));
    const { tabs, act } = await openTwoTabs();
    const seen: (string | undefined)[] = [];
    tabs[1].subscribe(() => seen.push(tabs[1].get().user?.email));
    act(0);
    await tabs[0].signIn(technician.email, "x");
    await vi.advanceTimersByTimeAsync(0);
    expect(tabs[1].get()).toMatchObject({ status: "authenticated", token: "staff" });
    expect(seen[0]).toBe(technician.email);
    tabs[1].dispose();
  });
});
