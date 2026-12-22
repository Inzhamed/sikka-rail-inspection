import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

/**
 * For the h1 of a page: takes focus after a navigation, so screen readers announce the new page and Tab starts from
 * its top. Not on the first page of a visit, where the browser already starts at the top.
 */
export function usePageHeading() {
  const heading = useRef<HTMLHeadingElement>(null);
  const { key, hash } = useLocation();
  const isFirstPage = useRef(key === "default");
  const goesToAnchor = useRef(hash !== "");
  useEffect(() => {
    if (!isFirstPage.current && !goesToAnchor.current) heading.current?.focus({ preventScroll: true });
  }, []);
  return { ref: heading, tabIndex: -1, "data-page-heading": "" } as const;
}
