import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigationType } from "react-router";
import { perTab } from "@/lib/storage";

const KEY = "sikka.scroll";
/** The visitor takes over. */
const TAKES_OVER = ["wheel", "touchmove", "pointerdown", "keydown"];

function stored(): Record<string, number> {
  try {
    return JSON.parse(perTab.get(KEY) ?? "{}");
  } catch {
    return {};
  }
}

function anchorOf(hash: string): Element | null {
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)));
  } catch {
    // "#%" is an address someone can type, and not an anchor.
    return null;
  }
}

/** Reloaded, or back from another site. Then the browser would return to the old place, and so do we. */
function isReturning(): boolean {
  const [load] = performance.getEntriesByType?.("navigation") ?? [];
  return !!load && (load as PerformanceNavigationTiming).type !== "navigate";
}

/** Goes to a place on a page that may still be too short for it, again each time the page grows. */
function goTo(top: number, onEnd: () => void): () => void {
  const observer = new ResizeObserver(attempt);
  function end() {
    observer.disconnect();
    TAKES_OVER.forEach((type) => window.removeEventListener(type, end));
    onEnd();
  }
  function attempt() {
    window.scrollTo({ top, behavior: "instant" });
    if (Math.abs(window.scrollY - top) < 2) end();
  }
  TAKES_OVER.forEach((type) => window.addEventListener(type, end, { passive: true }));
  observer.observe(document.body);
  attempt();
  return end;
}

/**
 * Where a page starts: at the top, at its anchor, or after going back at the place the visitor left. A browser does the
 * last one too, but before React has drawn the page, when there is nothing to scroll yet.
 */
export function useScrollPosition(): void {
  const { pathname, hash, key } = useLocation();
  const navigationType = useNavigationType();
  /** By history entry, so the same page can be in the history twice. The first entry of every visit is "default". */
  const [positions] = useState(stored);
  const shownPath = useRef<string>();

  useEffect(() => {
    const takeOver = () => void (window.history.scrollRestoration = "manual");
    const leave = () => {
      perTab.set(KEY, JSON.stringify(positions));
      // The landing page is in index.html, so there the browser is quicker.
      window.history.scrollRestoration = "auto";
    };
    takeOver();
    window.addEventListener("pageshow", takeOver);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pageshow", takeOver);
      window.removeEventListener("pagehide", leave);
    };
  }, [positions]);

  useEffect(() => {
    const isFirst = shownPath.current === undefined;
    const isNewPage = shownPath.current !== pathname;
    shownPath.current = pathname;

    const entry = pathname + key;
    let isMoving = false;
    let stop = () => {};
    const old = navigationType === "POP" && (!isFirst || isReturning()) ? positions[entry] : undefined;
    if (old !== undefined) {
      isMoving = true;
      stop = goTo(old, () => (isMoving = false));
    } else if (hash) {
      anchorOf(hash)?.scrollIntoView();
    } else if (isNewPage && !(isFirst && navigationType === "POP")) {
      // Not for a new ?defect=, which must not move the page.
      window.scrollTo(0, 0);
    }

    const save = () => {
      // The address changes before the page does. What happens in between belongs to neither.
      const isShown = (window.history.state?.key ?? "default") === key;
      if (isShown && !isMoving) positions[entry] = window.scrollY;
    };
    save();
    window.addEventListener("scroll", save, { passive: true });
    return () => {
      window.removeEventListener("scroll", save);
      stop();
    };
    // `key` changes with every step, also when the same link is used again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
