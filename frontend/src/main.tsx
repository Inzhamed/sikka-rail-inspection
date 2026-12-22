import { createRoot } from "react-dom/client";
import { App } from "@/app/app";
import { fromHashRoute } from "@/app/legacy-links";
import { createServices } from "@/app/services";
import { reloadOnStaleBuild } from "@/app/stale-build";
import "@/styles/index.css";

reloadOnStaleBuild();

const movedTo = fromHashRoute(window.location.hash, import.meta.env.BASE_URL);
if (movedTo) window.history.replaceState(null, "", movedTo);

createRoot(document.getElementById("root")!).render(<App services={createServices()} />);
