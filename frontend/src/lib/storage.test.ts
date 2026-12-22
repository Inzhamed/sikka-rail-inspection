import { afterEach, describe, expect, it, vi } from "vitest";
import { local } from "@/lib/storage";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  local.remove("sikka.test");
});

describe("storage", () => {
  it("is the browser's own when that works", () => {
    local.set("sikka.test", "a");
    expect(localStorage.getItem("sikka.test")).toBe("a");
    localStorage.setItem("sikka.test", "from another tab");
    expect(local.get("sikka.test")).toBe("from another tab");
    local.remove("sikka.test");
    expect(local.get("sikka.test")).toBeNull();
  });

  it("remembers until the page closes when the browser blocks it", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("Access is denied", "SecurityError");
    });
    expect(local.get("sikka.test")).toBeNull();
    local.set("sikka.test", "a");
    expect(local.get("sikka.test")).toBe("a");
    local.remove("sikka.test");
    expect(local.get("sikka.test")).toBeNull();
  });

  it("does not go back to the old value when the browser's storage is full", () => {
    local.set("sikka.test", "old");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    local.set("sikka.test", "new");
    expect(local.get("sikka.test")).toBe("new");
  });
});
