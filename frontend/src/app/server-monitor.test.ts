import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createServerMonitor } from "@/app/server-monitor";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const refused = () => Promise.reject(new Error("refused"));

it("says nothing for 2 seconds, then that the server is starting, then that it is ready", async () => {
  const probe = vi.fn(refused);
  const monitor = createServerMonitor(probe);
  monitor.check();
  await vi.advanceTimersByTimeAsync(1_900);
  expect(monitor.get().status).toBe("checking");
  await vi.advanceTimersByTimeAsync(200);
  expect(monitor.get()).toMatchObject({ status: "waking", waitingSince: expect.any(Number) });

  probe.mockResolvedValue({} as never);
  await vi.advanceTimersByTimeAsync(3_000);
  expect(monitor.get()).toEqual({ status: "ready", waitingSince: null });
});

it("gives up after 2 minutes, and starts again on request", async () => {
  const probe = vi.fn(refused);
  const monitor = createServerMonitor(probe);
  monitor.check();
  const waiting = expect(monitor.whenReady()).rejects.toMatchObject({ kind: "network" });
  await vi.advanceTimersByTimeAsync(120_000);
  await waiting;
  expect(monitor.get().status).toBe("offline");

  const calls = probe.mock.calls.length;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(probe).toHaveBeenCalledTimes(calls);

  probe.mockResolvedValue({} as never);
  monitor.check();
  await expect(monitor.whenReady()).resolves.toBeUndefined();
});

it("does not flicker when a server that was ready loses one request", async () => {
  const probe = vi.fn().mockResolvedValue({});
  const monitor = createServerMonitor(probe);
  monitor.check();
  await vi.advanceTimersByTimeAsync(0);
  const seen: string[] = [];
  monitor.subscribe(() => seen.push(monitor.get().status));

  monitor.check();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(new Set(seen)).toEqual(new Set(["ready"]));

  probe.mockImplementation(refused);
  monitor.check();
  await vi.advanceTimersByTimeAsync(2_100);
  expect(monitor.get().status).toBe("waking");
  monitor.stop();
});

it("asks once at a time", () => {
  const probe = vi.fn(() => new Promise(() => undefined));
  const monitor = createServerMonitor(probe);
  monitor.check();
  monitor.check();
  expect(probe).toHaveBeenCalledOnce();
  monitor.stop();
});

it("lets a caller stop waiting", async () => {
  const monitor = createServerMonitor(refused);
  const controller = new AbortController();
  const waiting = monitor.whenReady(controller.signal);
  controller.abort();
  await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
});
