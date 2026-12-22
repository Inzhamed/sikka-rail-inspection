import { landing, pageMeta } from "../src/content/landing";
import { ui } from "../src/content/ui";
import { defectDetail, expect, openDemo, openFromMenu, pageTitle, sampleRecords, test } from "./support/fixtures";

const record = sampleRecords[0];

test("a shared link opens its page, also for someone who is not signed in", async ({ page, request }) => {
  for (const [route, { title }] of Object.entries(pageMeta)) {
    const response = await request.get(route.slice(1));
    expect(response.status(), route).toBe(200);
    expect(await response.text(), route).toContain(`<title>${title.replace("&", "&amp;")}</title>`);
  }
  // The words of the landing page are in its HTML, for search engines and slow connections.
  expect(await (await request.get("")).text()).toContain(landing.hero.headline[1]);

  await page.goto(`map?defect=${record.id}`);
  await page.getByRole("button", { name: ui.login.openDemo }).click();
  await expect(defectDetail(page, record.displayName)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/map\\?defect=${record.id}$`));
  await expect(page).toHaveTitle(pageMeta["/map"].title);
});

test("links to the old site still lead somewhere", async ({ page, problems }) => {
  // Static hosts answer an unknown address with 404.html, which starts the app.
  problems.expect(/status of 404/);
  await openDemo(page);

  await page.goto(`#/dashboard?defect=${record.id}`);
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`/map\\?defect=${record.id}$`));
  await expect(defectDetail(page, record.displayName)).toBeVisible();

  await page.goto("history");
  await expect(page).toHaveURL(/\/defects$/);
  await expect(pageTitle(page, ui.defects.title)).toBeVisible();

  const missing = await page.goto("no-such-page");
  expect(missing?.status()).toBe(404);
  await expect(pageTitle(page, ui.notFound.title)).toBeVisible();
});

test("the back button goes through the pages in order", async ({ page }) => {
  await page.goto("");
  await page.getByRole("button", { name: landing.hero.primary }).first().click();
  await expect(pageTitle(page, ui.inspect.title)).toBeVisible();
  await openFromMenu(page, ui.nav.defects);
  await page.getByRole("link", { name: record.displayName }).first().click();
  await expect(defectDetail(page, record.displayName)).toBeVisible();

  await page.goBack();
  await expect(pageTitle(page, ui.defects.title)).toBeVisible();
  await page.goBack();
  await expect(pageTitle(page, ui.inspect.title)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(landing.hero.headline[0]);
});

test("the filters of the map are in its address", async ({ page }) => {
  await openDemo(page);
  const critical = sampleRecords.filter(({ severity, status }) => severity === "critical" && status !== "resolved");
  const rows = page.getByRole("list", { name: ui.map.listLabel }).getByRole("listitem");
  await page
    .getByRole("group", { name: ui.map.severityBar })
    .getByRole("button", { name: ui.severity.critical })
    .click();
  await expect(rows).toHaveCount(critical.length);
  await rows.first().getByRole("button").click();
  await expect(defectDetail(page, critical[0].displayName)).toBeVisible();

  await page.reload();
  const detail = defectDetail(page, critical[0].displayName);
  await expect(detail).toBeVisible();
  await detail.getByRole("button", { name: ui.common.close }).click();
  await expect(rows).toHaveCount(critical.length);
});

test("the back button returns to the same place on a long page", async ({ page }) => {
  await page.goto("");
  const end = page.getByRole("heading", { name: landing.closing.title });
  await end.scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: landing.hero.primary }).last().click();
  await expect(pageTitle(page, ui.inspect.title)).toBeInViewport();
  await page.goBack();
  await expect(end).toBeInViewport();
});

for (const chosen of ["dark", "light"] as const) {
  test(`the ${chosen} theme is there from the first paint`, async ({ page }) => {
    // The opposite of the device, so only the visitor's own choice explains the result.
    await page.emulateMedia({ colorScheme: chosen === "dark" ? "light" : "dark" });
    await page.addInitScript((theme) => localStorage.setItem("sikka.theme", theme), chosen);
    let start = () => {};
    const started = new Promise<void>((resolve) => (start = resolve));
    await page.route(/\/assets\/.*\.js$/, async (route) => {
      await started;
      await route.continue();
    });

    const isDark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
    await page.goto("", { waitUntil: "commit" });
    // Painted, while the app itself has not loaded yet.
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await isDark()).toBe(chosen === "dark");
    await page.evaluate(() => {
      const changes: string[] = [];
      Object.assign(window, { themeChanges: changes });
      new MutationObserver(() => changes.push(document.documentElement.className)).observe(document.documentElement, {
        attributeFilter: ["class"],
      });
    });

    // The first thing the app does once it has taken over the page.
    const running = page.waitForRequest(/\/api\/ready$/);
    start();
    await running;
    const other = chosen === "dark" ? "light" : "dark";
    const toggle = page.getByRole("button", { name: `${ui.nav.theme}: ${other}` });
    await expect(toggle).toBeVisible();
    expect(await isDark()).toBe(chosen === "dark");
    expect(await page.evaluate(() => (window as unknown as { themeChanges: string[] }).themeChanges)).toEqual(
      expect.not.arrayContaining([chosen === "dark" ? "" : "dark"]),
    );
    await toggle.click();
    await expect.poll(isDark).toBe(other === "dark");
  });
}
