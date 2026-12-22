import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { fromHashRoute } from "@/app/legacy-links";
import { admin, demoUser, technician } from "@/test/fixtures";
import { AppRoutes } from "@/app/app";
import { rememberSession, renderApp, renderWithServices } from "@/test/render";
import { asleep, failure, server, url } from "@/test/server";
import { setMedia } from "@/test/setup";

const address = () => screen.getByTestId("address").textContent;
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

describe("addresses", () => {
  it.each([
    ["/detect", "/inspect"],
    ["/dashboard?defect=defect-a", "/map?defect=defect-a"],
    ["/history", "/defects"],
  ])("sends %s to %s", async (from, to) => {
    rememberSession(demoUser);
    renderApp(from);
    await waitFor(() => expect(address()).toBe(to));
  });

  it("sends the old admin page to users", async () => {
    server.use(
      http.get(url("/auth/me"), () => HttpResponse.json(admin)),
      http.get(url("/users"), () => HttpResponse.json([admin, technician])),
    );
    rememberSession(admin);
    renderApp("/admin");
    await heading("Users");
    expect(await screen.findByText(technician.email)).toBeVisible();
  });

  it("understands links from the time of hash routes", () => {
    expect(fromHashRoute("#/dashboard?defect=1", "/sikka/")).toBe("/sikka/dashboard?defect=1");
    expect(fromHashRoute("#results", "/sikka/")).toBeNull();
  });

  it.each(["#//host.example/x", "#/\\\\host.example/x"])("never leave the site through %s", (hash) => {
    expect(fromHashRoute(hash, "/")).toBe("/host.example/x");
  });

  it("survives an anchor that is not valid", async () => {
    renderApp("/#%");
    expect(await screen.findByRole("heading", { level: 1 })).toBeVisible();
  });

  it("keeps pages for other roles closed", async () => {
    rememberSession(demoUser);
    renderApp("/users");
    await waitFor(() => expect(address()).toBe("/map"));
  });

  it("shows a page for unknown addresses", async () => {
    renderApp("/nowhere");
    await heading("Page not found");
    expect(document.title).toMatch(/^Page not found/);
  });

  it("scrolls to an anchor on the landing page", async () => {
    const scrolled: string[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      scrolled.push(this.id);
    });
    renderApp("/#results");
    await screen.findByRole("heading", { name: "Results" });
    await waitFor(() => expect(scrolled).toContain("results"));
  });
});

describe("moving between pages", () => {
  it("changes the title, moves focus to the heading and keeps the frame mounted", async () => {
    rememberSession(demoUser);
    renderApp("/map");
    expect(await heading("Map")).not.toHaveFocus();
    const navigation = screen.getByRole("navigation", { name: "Main" });

    await userEvent.click(within(navigation).getByRole("link", { name: "Defects" }));
    expect(await heading("Defects")).toHaveFocus();
    expect(document.title).toBe("All defects | Sikka rail defect detection");
    expect(screen.getByRole("navigation", { name: "Main" })).toBe(navigation);
  });

  it("does not take focus when only the selected defect changes", async () => {
    rememberSession(demoUser);
    renderApp("/map");
    const row = await screen.findByRole("button", { name: /Rail joint/ });
    await userEvent.click(row);
    await screen.findByRole("article", { name: "Rail joint" });
    expect(address()).toBe("/map?defect=defect-b");
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveFocus();
  });
});

describe("signing in", () => {
  it("comes back to the defect that was asked for, through the demo", async () => {
    renderApp("/map?defect=defect-a");
    await heading("Sign in");
    await userEvent.click(screen.getByRole("button", { name: "Open the demo" }));
    expect(await screen.findByRole("article", { name: "Squat" })).toBeVisible();
    expect(address()).toBe("/map?defect=defect-a");
  });

  it("comes back to the defect that was asked for, through the staff form", async () => {
    server.use(
      http.post(url("/auth/login"), () =>
        HttpResponse.json({ accessToken: "staff", tokenType: "bearer", user: technician }),
      ),
    );
    renderApp("/map?defect=defect-a");
    await heading("Sign in");
    await userEvent.type(screen.getByLabelText("Email"), technician.email);
    await userEvent.type(screen.getByLabelText("Password"), "not-a-real-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("article", { name: "Squat" })).toBeVisible();
    expect(address()).toBe("/map?defect=defect-a");
  });

  it("asks staff to sign in again when their session expires, and remembers the page", async () => {
    server.use(
      http.get(url("/auth/me"), () => HttpResponse.json(technician)),
      http.get(url("/reports"), () => failure(401)),
    );
    rememberSession(technician);
    renderApp("/reports?defect=defect-a");
    expect(await screen.findByText("Your session ended. Sign in to continue.")).toBeVisible();

    server.use(
      http.get(url("/reports"), () => HttpResponse.json([])),
      http.post(url("/auth/login"), () =>
        HttpResponse.json({ accessToken: "staff-2", tokenType: "bearer", user: technician }),
      ),
    );
    await userEvent.type(screen.getByLabelText("Email"), technician.email);
    await userEvent.type(screen.getByLabelText("Password"), "not-a-real-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await heading("Reports");
    expect(address()).toBe("/reports?defect=defect-a");
  });

  it("goes to the start page after leaving the demo", async () => {
    rememberSession(demoUser);
    renderApp("/map");
    await userEvent.click(await screen.findByRole("button", { name: "Leave the demo" }));
    await waitFor(() => expect(address()).toBe("/"));
    expect(localStorage.getItem("sikka.token")).toBeNull();
  });
});

describe("a server that is asleep", () => {
  it("opens the demo at once with stored records, and switches to live ones when it answers", async () => {
    server.use(asleep);
    const { services } = renderApp("/login");
    await userEvent.click(await screen.findByRole("button", { name: "Open the demo" }));
    expect(await screen.findByRole("button", { name: /Squat cluster/ })).toBeVisible();

    server.resetHandlers();
    // The next poll is up to 3 seconds away.
    await waitFor(() => expect(services.session.get().status).toBe("authenticated"), { timeout: 5_000 });
    expect(await screen.findByRole("button", { name: /Rail joint/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Squat cluster/ })).not.toBeInTheDocument();
  }, 10_000);

  it("never shows sample records to staff", async () => {
    server.use(asleep);
    rememberSession(technician);
    renderApp("/defects");
    const notices = await screen.findAllByText(/The server is starting/, undefined, { timeout: 4_000 });
    expect(notices[0]).toBeVisible();
    expect(screen.queryByText("Squat cluster")).not.toBeInTheDocument();
  }, 10_000);

  it("keeps a returning demo visitor signed in", async () => {
    server.use(asleep);
    rememberSession(demoUser, "my-token");
    renderApp("/map");
    await heading("Map");
    expect(localStorage.getItem("sikka.token")).toBe("my-token");
  });
});

it("works in a browser that blocks storage", async () => {
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("Access is denied", "SecurityError");
  });
  const { services } = renderApp("/login");
  await userEvent.click(await screen.findByRole("button", { name: "Open the demo" }));
  expect(await screen.findByRole("button", { name: /Rail joint/ })).toBeVisible();
  act(() => services.session.signOut());
  vi.restoreAllMocks();
});

it("tells a visitor about a demo that was renewed while the page was loading", async () => {
  server.use(
    http.get(url("/auth/me"), ({ request }) =>
      request.headers.get("Authorization") === "Bearer demo-token" ? HttpResponse.json(demoUser) : failure(401),
    ),
  );
  rememberSession(demoUser, "expired-token");
  const { services } = renderWithServices(null);
  await waitFor(() => expect(services.session.get().demoRenewed).toBe(true));
  renderWithServices(<AppRoutes />, { path: "/defects", services });
  expect(await screen.findByText("Your demo session ended, so we started a new one.")).toBeVisible();
  expect(services.session.get().demoRenewed).toBe(false);
});

it("renews an expired demo without interrupting what the visitor was doing", async () => {
  let calls = 0;
  server.use(
    http.get(url("/defects"), ({ request }) => {
      calls += 1;
      return request.headers.get("Authorization") === "Bearer demo-token"
        ? HttpResponse.json({ items: [], total: 0 })
        : failure(401);
    }),
  );
  rememberSession(demoUser, "expired-token");
  renderApp("/defects");
  expect(await screen.findByText("Your demo session ended, so we started a new one.")).toBeVisible();
  expect(await screen.findByText("No defects yet. Inspect a photo to add one.")).toBeVisible();
  expect(address()).toBe("/defects");
  expect(calls).toBeGreaterThan(1);
});

describe("theme", () => {
  /** The script in index.html, which runs before the first paint and before React. */
  const runHeadScript = () => {
    const script = /<script>([\s\S]*?)<\/script>/.exec(readFileSync("index.html", "utf8"))![1];
    act(() => void new Function("matchMedia", script)(window.matchMedia));
  };
  const isDark = () => document.documentElement.classList.contains("dark");

  it.each([
    ["dark", false, true],
    ["light", true, false],
    [null, true, true],
    [null, false, false],
  ])("is right before the first paint (chosen: %s, dark device: %s)", (chosen, darkDevice, expected) => {
    setMedia({ dark: darkDevice });
    if (chosen) localStorage.setItem("sikka.theme", chosen);
    document.documentElement.classList.toggle("dark", !expected);
    runHeadScript();
    expect(isDark()).toBe(expected);
  });

  it("is read from the same place as the switch writes it", async () => {
    renderApp("/");
    await userEvent.click(await screen.findByRole("button", { name: "Theme: dark" }));
    expect(isDark()).toBe(true);
    document.documentElement.classList.remove("dark");
    runHeadScript();
    expect(isDark()).toBe(true);
  });
});
