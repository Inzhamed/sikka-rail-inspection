/** Until 2026 the site used addresses like /#/dashboard?defect=1. Returns the address without "#", or null. */
export function fromHashRoute(hash: string, base: string): string | null {
  // "//host" would be another site, and browsers read a backslash as a slash.
  return hash.startsWith("#/") ? base.replace(/\/$/, "") + hash.slice(1).replace(/^[/\\]+/, "/") : null;
}

/** Old page names, still valid in links people saved. */
export const MOVED_PAGES = {
  "/detect": "/inspect",
  "/dashboard": "/map",
  "/history": "/defects",
  "/admin": "/users",
};
