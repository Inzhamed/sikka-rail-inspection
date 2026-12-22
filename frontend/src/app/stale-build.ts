const RELOADED_AT = "sikka.reloaded-at";
const MIN_INTERVAL = 60_000;

/**
 * After a new version is published, an open tab still asks for the old files, which are gone. Reload once to get the
 * new ones. If that already happened a moment ago the file is really missing, and the error boundary takes over.
 */
export function reloadOnStaleBuild(reload = () => window.location.reload()): void {
  window.addEventListener("vite:preloadError", (event) => {
    const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0);
    if (Date.now() - last < MIN_INTERVAL) return;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    event.preventDefault();
    reload();
  });
}
