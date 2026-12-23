import { delay, http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { configureClient, request, type ClientHooks } from "@/lib/api/client";
import { ApiError, errorReason, isTransient } from "@/lib/api/error";
import { failure, server, url } from "@/test/server";

const hooks = {
  getToken: vi.fn<ClientHooks["getToken"]>(),
  onUnauthorized: vi.fn<ClientHooks["onUnauthorized"]>(),
  onUnreachable: vi.fn<ClientHooks["onUnreachable"]>(),
};

beforeEach(() => {
  vi.resetAllMocks();
  hooks.getToken.mockReturnValue("token-1");
  hooks.onUnauthorized.mockResolvedValue(null);
  configureClient(hooks);
});

const failed = (promise: Promise<unknown>) =>
  promise.then(
    () => expect.fail("should have failed"),
    (error: ApiError) => error,
  );

describe("request", () => {
  it("sends the token, the query and JSON", async () => {
    server.use(
      http.post(url("/echo"), async ({ request: sent }) =>
        HttpResponse.json({
          token: sent.headers.get("Authorization"),
          query: new URL(sent.url).search,
          body: await sent.json(),
        }),
      ),
    );
    await expect(
      request("/echo", { method: "POST", body: { a: 1 }, query: { limit: 5, status: undefined } }),
    ).resolves.toEqual({ token: "Bearer token-1", query: "?limit=5", body: { a: 1 } });
  });

  it("returns undefined for an empty answer", async () => {
    server.use(http.delete(url("/thing"), () => new HttpResponse(null, { status: 204 })));
    await expect(request("/thing", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("reports status, detail and the wait of a 429", async () => {
    server.use(http.get(url("/busy"), () => failure(429, "Slow down", { "Retry-After": "720" })));
    const error = await failed(request("/busy"));
    expect(error).toMatchObject({ kind: "http", status: 429, detail: "Slow down", retryAfter: 720 });
    expect(errorReason(error)).toBe("Too many attempts. Try again in 12 minutes.");
    expect(isTransient(error)).toBe(false);
  });

  it("reads the message of a validation error", async () => {
    server.use(
      http.get(url("/bad"), () =>
        HttpResponse.json({ detail: [{ msg: "Value error, The password is too long" }] }, { status: 422 }),
      ),
    );
    const error = await failed(request("/bad"));
    expect(error.detail).toBe("The password is too long");
    expect(errorReason(error)).toBe("Some values are not valid. Check the form and try again.");
  });

  it("survives an HTML error page from a proxy", async () => {
    server.use(http.get(url("/proxy"), () => HttpResponse.html("<h1>Bad gateway</h1>", { status: 502 })));
    const error = await failed(request("/proxy"));
    expect(error).toMatchObject({ status: 502, detail: null });
    expect(isTransient(error)).toBe(true);
    expect(hooks.onUnreachable).toHaveBeenCalledOnce();
  });

  it("tells a network failure from a timeout", async () => {
    server.use(
      http.get(url("/gone"), () => HttpResponse.error()),
      http.get(url("/slow"), async () => {
        await delay(500);
        return HttpResponse.json({});
      }),
    );
    expect(await failed(request("/gone"))).toMatchObject({ kind: "network", status: null });
    expect(await failed(request("/slow", { timeout: 20 }))).toMatchObject({ kind: "timeout", status: null });
    expect(hooks.onUnreachable).toHaveBeenCalledTimes(2);
  });

  it("passes a cancellation on as it is", async () => {
    server.use(http.get(url("/slow"), () => delay("infinite")));
    const controller = new AbortController();
    const promise = request("/slow", { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(hooks.onUnreachable).not.toHaveBeenCalled();
  });

  it("repeats a refused call once with the renewed token", async () => {
    hooks.onUnauthorized.mockResolvedValue("token-2");
    const seen: (string | null)[] = [];
    server.use(
      http.get(url("/mine"), ({ request: sent }) => {
        seen.push(sent.headers.get("Authorization"));
        return seen.length === 1 ? failure(401) : HttpResponse.json("ok");
      }),
    );
    await expect(request("/mine")).resolves.toBe("ok");
    expect(seen).toEqual(["Bearer token-1", "Bearer token-2"]);
    expect(hooks.onUnauthorized).toHaveBeenCalledWith("token-1");
  });

  it("does not touch the session when signing in fails", async () => {
    server.use(http.post(url("/auth/login"), () => failure(401)));
    await failed(request("/auth/login", { method: "POST", body: {}, auth: false }));
    expect(hooks.onUnauthorized).not.toHaveBeenCalled();
  });
});

describe("errorReason", () => {
  const http = (status: number, detail = "") => new ApiError({ kind: "http", status, detail });

  it("says what a status means for the action that failed", () => {
    expect(errorReason(http(409), "saveUser")).toMatch(/already has this email/);
    expect(errorReason(http(400), "changePassword")).toMatch(/current password is not right/);
    expect(errorReason(http(404), "saveDefect")).toMatch(/too old to save/);
    expect(errorReason(new ApiError({ kind: "network" }), "inspect")).toMatch(/Your photo is still here/);
  });

  it("tells a limit from a record that changed", () => {
    expect(errorReason(http(409, "A defect can have at most 10 notes here"), "addNote")).toMatch(/limit of notes/);
    expect(errorReason(http(409, "A defect cannot go from resolved to scheduled"), "updateDefect")).toMatch(
      /Someone else changed this/,
    );
  });
});

describe("ApiError.secondsLeft", () => {
  it("counts down from the moment the answer arrived", () => {
    const error = new ApiError({ kind: "http", status: 429, retryAfter: 90 });
    expect(error.secondsLeft(Date.now() + 30_000)).toBeLessThanOrEqual(60);
    expect(error.secondsLeft(Date.now() + 200_000)).toBe(0);
  });
});
