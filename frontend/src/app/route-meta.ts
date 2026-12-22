/**
 * Every route with its title and description. Read at build time by build/route-pages.ts, which writes one HTML file
 * per route and gives the titles to the app. It runs outside Vite, so use relative imports here.
 */
import { pageMeta } from "../content/landing";
import { ui } from "../content/ui";

export interface RouteMeta {
  path: string;
  /** Source file of the page, so its HTML can preload it. */
  page: string;
  title: string;
  description: string;
  /** False for pages that are of no use to someone coming from a search engine. */
  indexed: boolean;
}

const internal = (title: string) => ({
  title: `${title} | Sikka rail defect detection`,
  description: pageMeta["/"].description,
  indexed: false,
});

export const ROUTES: RouteMeta[] = [
  { path: "/", page: "features/landing/landing-page.tsx", indexed: true, ...pageMeta["/"] },
  { path: "/inspect", page: "features/inspect/inspect-page.tsx", indexed: true, ...pageMeta["/inspect"] },
  { path: "/map", page: "features/map/map-page.tsx", indexed: true, ...pageMeta["/map"] },
  { path: "/defects", page: "features/defects/defects-page.tsx", indexed: true, ...pageMeta["/defects"] },
  { path: "/reports", page: "features/reports/reports-page.tsx", indexed: true, ...pageMeta["/reports"] },
  { path: "/login", page: "features/auth/login-page.tsx", indexed: true, ...pageMeta["/login"] },
  { path: "/users", page: "features/users/users-page.tsx", ...internal(ui.users.title) },
  { path: "/settings", page: "features/settings/settings-page.tsx", ...internal(ui.settings.title) },
];

export const NOT_FOUND: RouteMeta = { path: "/404", page: "app/not-found.tsx", ...internal(ui.notFound.title) };
