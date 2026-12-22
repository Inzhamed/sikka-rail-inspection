import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { AppRoutes } from "@/app/app";
import { createServices, ServicesProvider, type Services } from "@/app/services";
import { ThemeProvider } from "@/app/theme";
import type { User } from "@/lib/api/types";

/** Sign in before rendering, as if the browser remembered an earlier visit. */
export function rememberSession(user: User, token = "stored-token"): void {
  localStorage.setItem("sikka.token", token);
  localStorage.setItem("sikka.user", JSON.stringify(user));
}

/** Shows the current address, so tests can check it. */
function Address() {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="address">{pathname + search + hash}</output>;
}

export function renderWithServices(
  children: ReactNode,
  { path = "/", services = createServices() }: { path?: string; services?: Services } = {},
) {
  // Tests check what happens after a failure, not that the client waits a second between tries.
  const defaults = services.queryClient.getDefaultOptions();
  services.queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, retryDelay: 0 } });
  const view = render(
    <ThemeProvider>
      <ServicesProvider services={services}>
        <MemoryRouter initialEntries={[path]}>
          {children}
          <Address />
        </MemoryRouter>
      </ServicesProvider>
    </ThemeProvider>,
  );
  return { ...view, services };
}

/** The whole app at an address. */
export const renderApp = (path: string) => renderWithServices(<AppRoutes />, { path });
