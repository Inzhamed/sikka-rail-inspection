import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect } from "vitest";
import * as axeMatchers from "vitest-axe/matchers";
import { server } from "@/test/server";

expect.extend(axeMatchers);
// Pages are loaded on demand, and the first one of a test file also has to be compiled.
configure({ asyncUtilTimeout: 10_000 });

/** What jsdom lacks. `matches` answers media queries; a test can change it with setMedia(). */
const media = { dark: false, reducedMotion: false };
export function setMedia(changes: Partial<typeof media>): void {
  Object.assign(media, changes);
}

window.matchMedia = (query) => ({
  matches: query.includes("dark") ? media.dark : query.includes("reduced-motion") ? media.reducedMotion : false,
  media: query,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  addListener: () => undefined,
  removeListener: () => undefined,
  onchange: null,
  dispatchEvent: () => false,
});
class NoObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= NoObserver as unknown as typeof ResizeObserver;
globalThis.IntersectionObserver ??= NoObserver as unknown as typeof IntersectionObserver;
Element.prototype.scrollIntoView = () => undefined;
Element.prototype.hasPointerCapture = () => false;
Element.prototype.setPointerCapture = () => undefined;
Element.prototype.releasePointerCapture = () => undefined;
window.scrollTo = () => undefined;
// axe draws text to measure contrast, which only works in a real browser.
HTMLCanvasElement.prototype.getContext = () => null;
URL.createObjectURL ??= () => "blob:test";
URL.revokeObjectURL ??= () => undefined;
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
  // Node's fetch refuses the relative addresses that are normal in a browser.
  const fetchAbsolute = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    fetchAbsolute(typeof input === "string" ? new URL(input, window.location.href) : input, init);
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  localStorage.clear();
  sessionStorage.clear();
  setMedia({ dark: false, reducedMotion: false });
});
afterAll(() => server.close());
