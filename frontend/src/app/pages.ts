import { lazy } from "react";
import { loadPage } from "@/app/load-chunk";

/** Pages are separate files, loaded when they are first needed. */
const loaders = {
  "/": () => import("@/features/landing/landing-page"),
  "/login": () => import("@/features/auth/login-page"),
  "/inspect": () => import("@/features/inspect/inspect-page"),
  "/map": () => import("@/features/map/map-page"),
  "/defects": () => import("@/features/defects/defects-page"),
  "/reports": () => import("@/features/reports/reports-page"),
  "/users": () => import("@/features/users/users-page"),
  "/settings": () => import("@/features/settings/settings-page"),
};
const loadLayout = () => import("@/app/layout/app-layout");

export const LandingPage = lazy(() => loadPage(loaders["/"]));
export const LoginPage = lazy(() => loadPage(loaders["/login"]));
export const InspectPage = lazy(() => loadPage(loaders["/inspect"]));
export const MapPage = lazy(() => loadPage(loaders["/map"]));
export const DefectsPage = lazy(() => loadPage(loaders["/defects"]));
export const ReportsPage = lazy(() => loadPage(loaders["/reports"]));
export const UsersPage = lazy(() => loadPage(loaders["/users"]));
export const SettingsPage = lazy(() => loadPage(loaders["/settings"]));
export const NotFoundPage = lazy(() => loadPage(() => import("@/app/not-found")));
export const AppLayout = lazy(() => loadPage(loadLayout));

/** Start loading a page before it is opened, for example when the pointer reaches its link. Failing changes nothing. */
export function preloadPage(path: keyof typeof loaders): void {
  if (path !== "/" && path !== "/login") loadLayout().catch(() => undefined);
  loaders[path]().catch(() => undefined);
}
