import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ui } from "../../src/content/ui";
import { environment } from "./environment";

const SAMPLES = path.resolve(import.meta.dirname, "../../public/samples");
export const samplePhoto = (name: string) => path.join(SAMPLES, name);

/** The records every demo visitor sees. The server and the stored copy give them the same ids. */
export const sampleRecords: { id: string; displayName: string; severity: string; status: string }[] = JSON.parse(
  readFileSync(path.join(SAMPLES, "demo.json"), "utf8"),
).defects;

const TILE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mM8c+bMfwAGgAL+3h6nHgAAAABJRU5ErkJggg==",
  "base64",
);

/** What went wrong in the browser without the page saying so. A test fails when anything is left at its end. */
class Problems {
  private readonly found: string[] = [];
  private readonly expected: RegExp[] = [];

  add(problem: string) {
    this.found.push(problem);
  }
  /** For a test that causes an error on purpose: the browser logs every failed request. */
  expect(pattern: RegExp) {
    this.expected.push(pattern);
  }
  unexpected = () => this.found.filter((problem) => !this.expected.some((pattern) => pattern.test(problem)));
}

async function watch(context: BrowserContext, problems: Problems) {
  // Blocked by the Content Security Policy is a console error too.
  context.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) problems.add(`${message.text()} (${message.location().url})`);
  });
  // The first lines of a stack say what and where, the rest is React.
  context.on("weberror", (error) =>
    problems.add((error.error().stack || String(error.error())).split("\n").slice(0, 3).join("\n")),
  );

  // No test depends on the internet, and none sends anything to it.
  const own = [environment().siteUrl, environment().apiUrl].map((url) => new URL(url).origin);
  await context.route(
    ({ origin }) => !own.includes(origin),
    (route) => {
      const url = route.request().url();
      if (url.startsWith("https://tile.openstreetmap.org/"))
        return route.fulfill({ contentType: "image/png", body: TILE });
      problems.add(`Request to another site: ${url}`);
      return route.abort();
    },
  );
}

interface Fixtures {
  problems: Problems;
  /** Another person: a browser with its own storage, watched like the first one. */
  newVisitor: () => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  baseURL: async ({}, use) => use(environment().siteUrl),
  // eslint-disable-next-line no-empty-pattern
  problems: async ({}, use) => {
    const problems = new Problems();
    await use(problems);
    expect(problems.unexpected(), "errors in the browser").toEqual([]);
  },
  context: async ({ context, problems }, use) => {
    await watch(context, problems);
    await use(context);
  },
  newVisitor: async ({ browser, problems }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const context = await browser.newContext();
      contexts.push(context);
      await watch(context, problems);
      return context.newPage();
    });
    for (const context of contexts) await context.close();
  },
});

export { expect };

/** WCAG A and AA rules of axe on what is on screen now. */
export async function expectAccessible(page: Page) {
  // Colours are measured, so nothing may still be fading in.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const readable = violations.map(({ id, help, nodes }) => ({
    id,
    help,
    at: nodes.map(({ target }) => target.join(" ")),
  }));
  expect.soft(readable, `axe on ${page.url()}`).toEqual([]);
}

/** Through the menu, which a phone hides behind a button. */
export async function openFromMenu(page: Page, name: string) {
  // By width, not by looking for the button: a drawer that is still closing hides it for a moment.
  if (page.viewportSize()!.width < 768) await page.getByRole("button", { name: ui.nav.openMenu }).click();
  await page.getByRole("navigation", { name: ui.nav.label }).getByRole("link", { name, exact: true }).click();
  await expect(pageTitle(page, name)).toBeVisible();
}

export const pageTitle = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });

/** Everything about one defect: a panel beside the map, or a drawer on a phone. */
export const defectDetail = (page: Page, name: string) => page.getByRole("article", { name, exact: true });

/** Signs in as a demo visitor. */
export async function openDemo(page: Page) {
  await page.goto("login");
  await page.getByRole("button", { name: ui.login.openDemo }).click();
  await expect(pageTitle(page, ui.map.title)).toBeVisible();
}

export async function signIn(page: Page, { email, password }: { email: string; password: string }) {
  await page.getByLabel(ui.login.email).fill(email);
  await page.getByLabel(ui.login.password).fill(password);
  await page.getByRole("button", { name: ui.login.submit, exact: true }).click();
}

/** Opens the device's file window from a button and chooses a file in it. */
export async function chooseFile(page: Page, button: string, file: Parameters<Page["setInputFiles"]>[1]) {
  const window = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button }).click();
  await (await window).setFiles(file);
}

/** The labels drawn on the photo, such as "Squat 74%". The number depends on the processor, so never test it. */
export const boxLabels = (page: Page) => page.locator("figure [data-detection-label]");

/** The message at the edge of the screen after an action. The same words can also be part of a list. */
export const toast = (page: Page, text: string) => page.locator("[data-sonner-toast]").getByText(text, { exact: true });

/** From a finding on screen to a saved defect. Returns the id of the defect. */
export async function saveFinding(page: Page, isJoint = false): Promise<string> {
  await page.getByRole("button", { name: isJoint ? ui.inspect.saveJoint : ui.inspect.save, exact: true }).click();
  await expect(toast(page, isJoint ? ui.toast.jointSaved : ui.toast.defectSaved)).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/map\?defect=[0-9a-f]{24}$/);
  return new URL(page.url()).searchParams.get("defect")!;
}
