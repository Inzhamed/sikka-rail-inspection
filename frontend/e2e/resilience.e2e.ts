import { landing } from "../src/content/landing";
import { reportWords } from "../src/content/reports";
import { ui } from "../src/content/ui";
import {
  boxLabels,
  chooseFile,
  defectDetail,
  expect,
  openDemo,
  pageTitle,
  samplePhoto,
  saveFinding,
  test,
} from "./support/fixtures";

test("the demo works in a browser that blocks storage", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, {
        get: () => {
          throw new DOMException("Access is denied for this document.", "SecurityError");
        },
      });
    }
  });
  await page.goto("");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(landing.hero.headline[0]);
  await page.getByRole("button", { name: landing.hero.primary }).first().click();
  await page
    .getByRole("button", { name: ui.inspect.sampleFrame("Squat"), exact: true })
    .first()
    .click();
  await expect(boxLabels(page)).toBeVisible();
  await saveFinding(page);
  await expect(defectDetail(page, ui.classes.Squats.name)).toBeVisible();
});

test("leaving the demo in one tab leaves it in the other", async ({ page, context }) => {
  await openDemo(page);
  const second = await context.newPage();
  await second.goto("map");
  await expect(pageTitle(second, ui.map.title)).toBeVisible();

  const sessions: string[] = [];
  context.on("request", (request) => request.url().endsWith("/auth/demo") && sessions.push(request.url()));
  if (page.viewportSize()!.width < 768) await page.getByRole("button", { name: ui.nav.openMenu }).click();
  await page.getByRole("button", { name: ui.nav.leaveDemo }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(landing.hero.headline[0]);
  await expect(second.getByRole("banner").getByRole("heading", { name: ui.map.title })).toHaveCount(0);

  // Neither tab may start a new demo behind the visitor's back, which would also sign the first one in again.
  await page.waitForTimeout(1_000);
  expect(sessions).toEqual([]);
  await page.reload();
  await expect(page.getByRole("banner").getByRole("link", { name: landing.header.signIn })).toBeVisible();
});

test("a lost connection does not cost what was typed", async ({ page, context, problems, isMobile }) => {
  problems.expect(/ERR_INTERNET_DISCONNECTED|dynamically imported module/);
  await openDemo(page);
  await page.goto("inspect?sample=squats-1");
  const note = page.getByLabel(ui.inspect.note);
  await note.fill("Crack on the inner side");
  // The map of the form is there, so nothing it needs is still on its way.
  await expect(page.getByRole("region", { name: ui.inspect.where })).toBeVisible();

  await context.setOffline(true);
  if (isMobile) await page.getByRole("button", { name: ui.nav.openMenu }).click();
  // A link loads its page when the pointer or, without one, the focus reaches it. A failure once reloaded this page.
  const link = page.getByRole("navigation", { name: ui.nav.label }).getByRole("link", { name: ui.nav.reports });
  const failed = page.waitForEvent("requestfailed", (request) => request.url().endsWith(".js"));
  await (isMobile ? link.focus() : link.hover());
  await failed;
  await page.waitForTimeout(500);
  await expect(note).toHaveValue("Crack on the inner side");

  await context.setOffline(false);
  await link.click();
  await expect(pageTitle(page, reportWords.title)).toBeVisible();
});

test("the crop setting of one photo is not used for the next", async ({ page }) => {
  await openDemo(page);
  const crops: (string | undefined)[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST" || !request.url().endsWith("/analyses")) return;
    crops.push(
      request
        .postDataBuffer()
        ?.toString("latin1")
        .match(/name="railCrop"\r\n\r\n(\w+)/)?.[1],
    );
  });
  await page.goto("inspect?sample=field-1");
  await page.getByText(ui.inspect.howDecided).click();
  await page.getByRole("radio", { name: ui.inspect.cropOptions.never.name }).check();
  await page.getByRole("button", { name: ui.inspect.inspectAgain }).last().click();
  await expect.poll(() => crops).toEqual(["never"]);
  await expect(page.getByText(ui.inspect.inspecting, { exact: true })).toHaveCount(0, { timeout: 20_000 });

  await chooseFile(page, landing.hero.secondary, samplePhoto("squats-2.jpg"));
  await expect.poll(() => crops).toEqual(["never", "auto"]);
});
