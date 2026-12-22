import { useCallback, useSyncExternalStore } from "react";

/** For layouts that differ in more than style, so only one of them is in the page. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

/** Below Tailwind's `md`. */
export const PHONE = "(max-width: 767.98px)";
/** Below Tailwind's `lg`, where there is no room for a panel beside the map. */
export const NO_SIDE_PANEL = "(max-width: 1023.98px)";
/** Fingers need larger targets than a mouse. */
export const TOUCH = "(pointer: coarse)";
