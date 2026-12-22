import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { demoUser } from "@/test/fixtures";
import { rememberSession, renderApp } from "@/test/render";
import { server } from "@/test/server";

vi.mock("@/features/inspect/location-picker", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});

it("can still be filled in and saved when its map does not load", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  server.use(http.head("*", () => HttpResponse.error()));
  rememberSession(demoUser);
  renderApp("/inspect?sample=joint-1");

  const alert = await screen.findByRole("alert");
  expect(within(alert).getByRole("button")).toHaveAttribute("type", "button");
  expect(screen.getByRole("heading", { level: 2, name: "Rail joint found" })).toBeVisible();
  expect(screen.getByLabelText("Latitude")).toBeEnabled();
  expect(screen.getByRole("button", { name: "Save joint" })).toBeEnabled();
});
