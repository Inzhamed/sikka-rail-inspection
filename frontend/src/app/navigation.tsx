import { useEffect } from "react";
import { Navigate, useLocation } from "react-router";
import titles from "virtual:page-titles";
import { useScrollPosition } from "@/app/scroll-position";
import { ui } from "@/content/ui";

/**
 * What a browser does by itself on a real page load: set the title, go to the right place on the page.
 * Render it inside the Suspense boundary of the pages, so the anchor exists by the time this runs. Focus is handled by
 * the page's own heading (usePageHeading).
 */
export function PageEffects() {
  const { pathname } = useLocation();

  useEffect(() => {
    // Static hosts may add a slash at the end of an address.
    document.title = titles[pathname.replace(/\/+$/, "") || "/"] ?? titles["/404"];
  }, [pathname]);

  useScrollPosition();

  return null;
}

/** First thing Tab reaches. Every page has a <main id="main">. */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="fixed left-3 top-3 z-50 -translate-y-20 rounded bg-primary px-4 py-2 font-semibold text-primary-foreground focus:translate-y-0"
      onClick={(event) => {
        // Not through the address bar: "#main" would replace the anchor a visitor may want to share.
        event.preventDefault();
        document.getElementById("main")?.focus();
      }}
    >
      {ui.app.skipToContent}
    </a>
  );
}

/** Sends an old address to the page that replaced it, with its query string. */
export function MovedTo({ path }: { path: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: path, search, hash }} replace />;
}
