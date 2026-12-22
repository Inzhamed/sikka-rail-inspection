import { lazy, Suspense, type ComponentType, type ReactNode } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { ErrorBoundary } from "@/app/error-boundary";
import { FullPageSpinner } from "@/app/full-page-spinner";
import { MOVED_PAGES } from "@/app/legacy-links";
import { MovedTo, PageEffects, SkipLink } from "@/app/navigation";
import {
  AppLayout,
  DefectsPage,
  InspectPage,
  LandingPage,
  LoginPage,
  MapPage,
  NotFoundPage,
  ReportsPage,
  SettingsPage,
  UsersPage,
} from "@/app/pages";
import { RequireSession } from "@/app/require-session";
import { ServicesProvider, type Services } from "@/app/services";
import { ThemeProvider } from "@/app/theme";

// The condition is a constant at build time, so production has neither the route nor the file.
const ComponentsPage = import.meta.env.DEV ? lazy(() => import("@/dev/components-page")) : null;

export function AppRoutes() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <PageEffects />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireSession>
              <AppLayout />
            </RequireSession>
          }
        >
          <Route path="/inspect" element={<InspectPage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/defects" element={<DefectsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route
            path="/settings"
            element={
              <RequireSession roles={["admin", "technician"]}>
                <SettingsPage />
              </RequireSession>
            }
          />
          <Route
            path="/users"
            element={
              <RequireSession roles={["admin"]}>
                <UsersPage />
              </RequireSession>
            }
          />
        </Route>
        {Object.entries(MOVED_PAGES).map(([from, to]) => (
          <Route key={from} path={from} element={<MovedTo path={to} />} />
        ))}
        {ComponentsPage && <Route path="/dev/components" element={<ComponentsPage />} />}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

interface AppProps {
  services: Services;
  /** The prerender has no address bar and brings its own. */
  Router?: ComponentType<{ basename: string; children: ReactNode }>;
}

export function App({ services, Router = BrowserRouter }: AppProps) {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <ServicesProvider services={services}>
          <Router basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <SkipLink />
            <AppRoutes />
          </Router>
        </ServicesProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
