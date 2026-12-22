import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "@/app/app";
import { fromHashRoute } from "@/app/legacy-links";
import { createServices } from "@/app/services";
import { reloadOnStaleBuild } from "@/app/stale-build";
import "@/styles/index.css";

reloadOnStaleBuild();

const movedTo = fromHashRoute(window.location.hash, import.meta.env.BASE_URL);
if (movedTo) window.history.replaceState(null, "", movedTo);

const root = document.getElementById("root")!;
const app = <App services={createServices()} />;

// index.html already holds the landing page (src/prerender.tsx). It is also what some hosts serve for other addresses,
// and an old hash link has just moved elsewhere: start those from an empty page.
if (root.hasChildNodes() && window.location.pathname === import.meta.env.BASE_URL) {
  hydrateRoot(root, app);
} else {
  root.replaceChildren();
  createRoot(root).render(app);
}
