import { lazy } from "react";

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

export const LandingPage = lazy(loaders["/"]);
export const LoginPage = lazy(loaders["/login"]);
export const InspectPage = lazy(loaders["/inspect"]);
export const MapPage = lazy(loaders["/map"]);
export const DefectsPage = lazy(loaders["/defects"]);
export const ReportsPage = lazy(loaders["/reports"]);
export const UsersPage = lazy(loaders["/users"]);
export const SettingsPage = lazy(loaders["/settings"]);
export const NotFoundPage = lazy(() => import("@/app/not-found"));
export const AppLayout = lazy(loadLayout);

/** Start loading a page before it is opened, for example when the pointer reaches its link. */
export function preloadPage(path: keyof typeof loaders): void {
  if (path !== "/" && path !== "/login") loadLayout().catch(() => undefined);
  loaders[path]().catch(() => undefined);
}
