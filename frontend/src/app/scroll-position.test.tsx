import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserRouter, Link } from "react-router";
import { useScrollPosition } from "@/app/scroll-position";

/** jsdom has no layout: a page with a height that changes, and a window that cannot scroll past its end. */
let height = 0;
let position = 0;
let watchers: (() => void)[] = [];

function scroll(to: number) {
  position = Math.min(to, height);
  fireEvent.scroll(window);
}

function drawPage(newHeight: number) {
  height = newHeight;
  if (position > height) scroll(height);
  act(() => watchers.forEach((watcher) => watcher()));
}

function Site() {
  useScrollPosition();
  return (
    <>
      <Link to="/long">long</Link>
      <Link to="/short">short</Link>
      <Link to="/long?defect=a">select</Link>
      <Link to="/long#results">results</Link>
      <h2 id="results">Results</h2>
    </>
  );
}

const open = () =>
  render(
    <BrowserRouter>
      <Site />
    </BrowserRouter>,
  );
const follow = (name: string) => fireEvent.click(screen.getByRole("link", { name }));
async function back() {
  const moved = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
  await act(async () => {
    window.history.back();
    await moved;
  });
}

beforeEach(() => {
  height = 5000;
  position = 0;
  watchers = [];
  window.history.replaceState(null, "", "/long");
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => position);
  vi.spyOn(window, "scrollTo").mockImplementation((...args: unknown[]) => {
    const [first, second] = args;
    scroll(typeof first === "object" ? ((first as ScrollToOptions).top ?? 0) : (second as number));
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: () => void) {}
      observe() {
        watchers.push(this.callback);
      }
      disconnect() {
        watchers = watchers.filter((watcher) => watcher !== this.callback);
      }
    },
  );
  return () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
});

describe("the place on a page", () => {
  it("is the top on a new page, and the old place after going back, once the page is long enough", async () => {
    open();
    scroll(4660);
    follow("short");
    await waitFor(() => expect(position).toBe(0));
    drawPage(600);

    await back();
    expect(position).toBe(600);
    drawPage(3000);
    drawPage(5000);
    expect(position).toBe(4660);
    // Done: what the visitor does next is theirs.
    scroll(100);
    drawPage(6000);
    expect(position).toBe(100);
  });

  it("is not taken from a visitor who scrolls before the page is complete", async () => {
    open();
    scroll(4660);
    follow("short");
    drawPage(600);
    await back();
    fireEvent.wheel(window);
    scroll(200);
    drawPage(5000);
    expect(position).toBe(200);
  });

  it("stays when only the selected defect changes", () => {
    open();
    scroll(900);
    follow("select");
    expect(position).toBe(900);
  });

  it("is the anchor for a link to one, and the old place when going back from it", async () => {
    const toAnchor = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => scroll(2000));
    open();
    scroll(300);
    follow("results");
    expect(position).toBe(2000);
    await back();
    expect(position).toBe(300);
    expect(toAnchor).toHaveBeenCalledOnce();
  });

  it("is not carried over to a new visit in the same tab", async () => {
    const first = open();
    scroll(4660);
    fireEvent(window, new Event("pagehide"));
    first.unmount();

    position = 0;
    window.history.replaceState(null, "", "/long");
    open();
    expect(position).toBe(0);
    follow("short");
    await back();
    expect(position).toBe(0);
  });

  it("is kept apart from the first page of another visit", async () => {
    const first = open();
    scroll(4660);
    fireEvent(window, new Event("pagehide"));
    first.unmount();

    // Entries that the app did not add have no key of their own.
    position = 0;
    window.history.replaceState(null, "", "/short");
    const second = open();
    fireEvent(window, new Event("pagehide"));
    second.unmount();

    window.history.replaceState(null, "", "/long");
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([
      { type: "back_forward" } as unknown as PerformanceEntry,
    ]);
    open();
    expect(position).toBe(4660);
  });
});
