import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChunkError, loadPage, loadPart, watchTyping } from "@/app/load-chunk";

const missing = () => Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
const env = { siteAnswers: vi.fn<() => Promise<boolean>>(), reload: vi.fn() };
/** Settles when loading failed, and stays pending while the page reloads. */
const outcome = (promise: Promise<unknown>) =>
  Promise.race([promise.catch((error) => error), new Promise((resolve) => setTimeout(resolve, 20, "pending"))]);

beforeEach(() => {
  vi.resetAllMocks();
  document.body.innerHTML = "";
});

describe("a page file that does not load", () => {
  it("reloads once when the site answers, and not in a loop", async () => {
    env.siteAnswers.mockResolvedValue(true);
    expect(await outcome(loadPage(missing, env))).toBe("pending");
    expect(await outcome(loadPage(missing, env))).toBeInstanceOf(ChunkError);
    expect(env.reload).toHaveBeenCalledOnce();
  });

  it("does not reload into the browser's error page without a connection", async () => {
    env.siteAnswers.mockResolvedValue(false);
    expect(await outcome(loadPage(missing, env))).toBeInstanceOf(ChunkError);
    expect(env.reload).not.toHaveBeenCalled();
  });

  it("does not throw away what someone is typing when only a part of the page is missing", async () => {
    watchTyping();
    env.siteAnswers.mockResolvedValue(true);
    document.body.innerHTML = "<textarea></textarea>";
    const field = document.querySelector("textarea")!;
    field.value = "Half a note";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    expect(await outcome(loadPart(missing, env))).toBeInstanceOf(ChunkError);
    expect(env.reload).not.toHaveBeenCalled();

    field.value = "";
    expect(await outcome(loadPart(missing, env))).toBe("pending");
    expect(env.reload).toHaveBeenCalledOnce();
  });

  it("passes on what did load", async () => {
    await expect(loadPage(() => Promise.resolve("page"), env)).resolves.toBe("page");
    expect(env.siteAnswers).not.toHaveBeenCalled();
  });
});
