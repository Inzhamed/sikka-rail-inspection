import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { scores } from "virtual:landing-data";
import { landing } from "@/content/landing";
import { REPAIR_STEPS } from "@/lib/severity";
import { rememberSession, renderApp } from "@/test/render";
import { demoUser } from "@/test/fixtures";
import { asleep, server } from "@/test/server";

const start = async () => {
  const view = renderApp("/");
  await screen.findByRole("heading", { level: 1, name: /^Find rail damage/ });
  return view;
};

describe("the landing page", () => {
  it("names its author and is complete without the server", async () => {
    server.use(asleep);
    await start();
    expect(screen.getByRole("link", { name: "Hamed Abdelaziz Inezarene" })).toBeVisible();
    const strip = screen.getByRole("group", { name: landing.hero.stripLabel });
    expect(within(strip).getAllByRole("button")).toHaveLength(8);
    expect(screen.getAllByText(scores.test.map50.text).length).toBeGreaterThan(0);
  });

  it("starts the demo before it opens Inspect", async () => {
    server.use(asleep);
    await start();
    await userEvent.click(screen.getAllByRole("button", { name: "Use your own photo" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Inspect a photo" })).toBeVisible();
    expect(screen.getByTestId("address")).toHaveTextContent(/^\/inspect$/);
  });

  it("opens a finished result with its main button, because most visitors have no rail photo", async () => {
    server.use(asleep);
    await start();
    await userEvent.click(screen.getAllByRole("button", { name: landing.hero.primary })[0]);
    expect(await screen.findByRole("heading", { name: "Squat found" })).toBeVisible();
    expect(screen.getByTestId("address")).toHaveTextContent("/inspect?sample=squats-1");
  });

  it("names the parts it is built with", async () => {
    await start();
    for (const part of ["YOLOv8n", "ONNX Runtime", "FastAPI", "MongoDB", "React", "PySide6"]) {
      expect(document.body).toHaveTextContent(part);
    }
  });

  it("opens the result of a photo from the strip", async () => {
    server.use(asleep);
    await start();
    await userEvent.click(screen.getByRole("button", { name: "Open the result: Healthy rail" }));
    expect(await screen.findByRole("heading", { name: "No damage found in this photo" })).toBeVisible();
    expect(screen.getByTestId("address")).toHaveTextContent("/inspect?sample=healthy-1");
  });

  it("ends the strip on damage, because that is where it comes to rest", async () => {
    await start();
    const strip = screen.getByRole("group", { name: landing.hero.stripLabel });
    expect(within(strip).getAllByRole("button").at(-1)).toHaveAccessibleName("Open the result: Squat");
  });

  it("leads people with a session back to the map", async () => {
    rememberSession(demoUser);
    await start();
    expect(screen.getByRole("link", { name: "Open the map" })).toHaveAttribute("href", "/map");
  });

  it("keeps its table a table on a phone, and shows every status", async () => {
    await start();
    const table = screen.getByRole("table", { name: landing.comparison.title });
    expect(within(table).getAllByRole("columnheader")).toHaveLength(3);
    expect(within(table).getByRole("rowheader", { name: "Time per photo, all cores" })).toBeVisible();
    expect(screen.getAllByText(/^(Pending|Scheduled|In progress|Resolved)$/)).toHaveLength(REPAIR_STEPS.length);
  });
});

describe("the results", () => {
  const { rows, reading } = landing.results;

  it("give the stricter score the same form as the first one, with its interval", () => {
    const strict = {
      photos: 171,
      map50: { ...scores.test.map50, text: "0.901", interval: "0.8 to 1" },
      deployedMap50: null,
    };
    const [test, kept] = rows({ ...scores, strict });
    expect(kept).toMatchObject({ value: "0.901", measure: "mAP50, 95% interval 0.8 to 1" });
    expect(Object.keys(kept)).toEqual(Object.keys(test));
    expect(kept.text).toContain("171 photos");
  });

  it("read well while the stricter score is missing", () => {
    const pending = { ...scores, strict: null };
    expect(rows(pending)).toHaveLength(rows(scores).length);
    expect(rows(pending)[1]).toMatchObject({ value: "Running", score: null });
    const text = JSON.stringify([rows(pending), reading(pending), landing.lessons.items(pending)]);
    expect(text).not.toMatch(/undefined|null null|NaN|never saw/);
  });

  it("explain both metrics, and why the same model has two times", () => {
    expect(landing.results.metrics.map(({ name }) => name)).toEqual(["mAP50", "mAP50-95"]);
    const time = rows(scores).at(-1)!;
    expect(time.label).toBe("Time per photo, one thread");
    expect(time.text).toMatch(/all cores/);
  });

  it("include the weak number", () => {
    expect(rows(scores).map(({ value }) => value)).toContain(scores.test.squatMap50_95.text);
  });
});
