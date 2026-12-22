import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

/** For code that animates outside CSS, such as a map moving to a selection. CSS animations use the media query. */
export const prefersReducedMotion = (): boolean => window.matchMedia(QUERY).matches;

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export const useReducedMotion = (): boolean => useSyncExternalStore(subscribe, prefersReducedMotion);
