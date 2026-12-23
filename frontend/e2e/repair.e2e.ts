import { landing } from "../src/content/landing";
import { reportWords } from "../src/content/reports";
import { ui } from "../src/content/ui";
import {
  boxLabels,
  defectDetail,
  expect,
  expectAccessible,
  pageTitle,
  saveFinding,
  test,
  toast,
} from "./support/fixtures";

test("a visitor follows a finding from the landing page to a printed report", async ({ page, isMobile }) => {
  await test.step("the landing page and its anchors", async () => {
    await page.goto("");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(landing.hero.headline[0]);
    await expectAccessible(page);
    const results = page.getByRole("heading", { name: landing.results.title, exact: true });
    await expect(results).not.toBeInViewport();
    // The links are not in the header of a phone, but people share the address.
    if (isMobile) await page.goto("#results");
    else await page.getByRole("link", { name: landing.header.links.results, exact: true }).click();
    await expect(results).toBeInViewport();
    // Not hidden under the header, which stays at the top.
    const header = await page.getByRole("banner").boundingBox();
    expect((await results.boundingBox())!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  });

  await test.step("the main button opens a stored result, with the box on the photo", async () => {
    await page.getByRole("button", { name: landing.hero.primary }).first().click();
    await expect(pageTitle(page, ui.inspect.title)).toBeVisible();
    await expect(page.getByRole("heading", { name: ui.verdict.damage.title(ui.classes.Squats.name) })).toBeVisible();
    await expect(boxLabels(page)).toHaveText(/^Squat \d+%$/);
    await expect(boxLabels(page)).toBeVisible();
    await expect(page.getByText(ui.inspect.storedLabel)).toBeVisible();
    await expectAccessible(page);
  });

  await test.step("saving it needs no typing", async () => {
    await expect(page.getByLabel(ui.inspect.latitude)).toHaveValue(/^3\d\.\d+$/);
    await expect(page.getByLabel(ui.inspect.longitude)).toHaveValue(/^-?\d\.\d+$/);
    await saveFinding(page);
  });

  const detail = defectDetail(page, ui.classes.Squats.name);
  await test.step("the new defect is open on the map", async () => {
    await expect(detail).toBeVisible();
    await expect(page.locator('.severity-marker[data-selected="true"]')).toHaveCount(1);
    await expectAccessible(page);
  });

  await test.step("schedule the repair and leave a note", async () => {
    await detail.getByRole("button", { name: ui.defect.schedule }).click();
    await expect(toast(page, ui.toast.repairScheduled)).toBeVisible();
    await expect(detail.getByRole("button", { name: ui.defect.unschedule })).toBeVisible();
    await detail.getByLabel(ui.defect.notePlaceholder).fill("Bring the small grinder.");
    await detail.getByRole("button", { name: ui.defect.addNote }).click();
    await expect(toast(page, ui.toast.noteAdded)).toBeVisible();
    await expect(detail.getByText("Bring the small grinder.")).toBeVisible();
  });

  await test.step("file the report", async () => {
    await detail.getByRole("link", { name: ui.defect.fileReport }).click();
    await expect(pageTitle(page, reportWords.title)).toBeVisible();
    await expect(page.getByLabel(reportWords.reportTitle, { exact: true })).toHaveValue(/^Squat repair, /);
    await page.getByLabel(reportWords.workDone).fill("Ground the rail head over 40 cm.");
    await page.getByRole("button", { name: reportWords.submit, exact: true }).click();
    await expect(toast(page, ui.toast.reportFiledAndResolved)).toBeVisible();
  });

  await test.step("the report prints as one page, without the app around it", async () => {
    await page
      .getByRole("listitem")
      .filter({ hasText: "Ground the rail head over 40 cm." })
      .getByRole("link", { name: /^Squat repair, / })
      .click();
    const sheet = page.getByRole("article", { name: /^Squat repair, / });
    await expect(sheet.getByText(ui.status.resolved)).toBeVisible();
    await expect(sheet.getByRole("img", { name: ui.inspect.photoAlt("Squat") })).toBeVisible();
    await expectAccessible(page);

    await page.emulateMedia({ media: "print" });
    await expect(sheet.getByText("Ground the rail head over 40 cm.")).toBeVisible();
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("button", { name: reportWords.print })).toBeHidden();
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  });
});
