import { correct } from "../src/content/correct";
import { reportWords } from "../src/content/reports";
import { ui } from "../src/content/ui";
import {
  boxLabels,
  defectDetail,
  expect,
  expectAccessible,
  openDemo,
  saveFinding,
  test,
  toast,
} from "./support/fixtures";

test("a person corrects the model, the place, and themselves", async ({ page }) => {
  const name = ui.classes.Squats.name;
  const detail = defectDetail(page, name);

  await test.step("report damage in a photo the model calls healthy", async () => {
    await openDemo(page);
    await page.goto("inspect?sample=healthy-1");
    await expect(page.getByRole("heading", { name: ui.verdict.healthy.title })).toBeVisible();
    await page.getByRole("button", { name: correct.missed.action }).click();
    await expect(page.getByRole("heading", { name: correct.missed.type })).toBeInViewport();
    await page.getByRole("checkbox", { name: new RegExp(ui.classes.Squats.explanation.slice(0, 20)) }).check();
    await expectAccessible(page);
    if (!(await page.getByLabel(ui.inspect.latitude).inputValue())) {
      await page.getByLabel(ui.inspect.latitude).fill("36.19");
      await page.getByLabel(ui.inspect.longitude).fill("5.41");
    }
    await saveFinding(page);
    await expect(detail.getByText(correct.missed.noScore)).toBeVisible();
    await expect(boxLabels(page)).toHaveCount(0);
  });

  await test.step("correct its place", async () => {
    await detail.getByRole("button", { name: correct.place.action }).click();
    await detail.getByLabel(ui.inspect.latitude).fill("35.7");
    await detail.getByLabel(ui.inspect.longitude).fill("-0.64");
    await expectAccessible(page);
    await detail.getByRole("button", { name: correct.place.save }).click();
    await expect(toast(page, correct.place.done)).toBeVisible();
    await expect(detail.getByText("35.70000, -0.64000")).toBeVisible();
    await expect(detail.getByRole("heading", { level: 2 }).locator("..")).toContainText("Oran");
    await expect(detail.getByText(/^was /)).toBeVisible();
  });

  await test.step("take it back: it was nothing", async () => {
    await detail.getByRole("button", { name: ui.defect.falseAlarm }).click();
    await expect(toast(page, ui.toast.falseAlarm)).toBeVisible();
    await expectAccessible(page);
    await page.reload();
    await expect(detail.getByRole("button", { name: ui.defect.reopen })).toBeVisible();
    await expect(detail.getByRole("link", { name: ui.defect.fileReport })).toHaveCount(0);
  });
});

test("the record says who changed what, and a filed report can be corrected", async ({ page }) => {
  const name = ui.classes.Squats.name;
  const detail = defectDetail(page, name);
  await openDemo(page);
  await page.goto("inspect?sample=squats-1");
  await saveFinding(page);

  await test.step("the team is in the history", async () => {
    await detail.getByLabel(ui.defect.team, { exact: true }).fill("Team A");
    await detail.getByLabel(ui.defect.team, { exact: true }).press("Enter");
    await expect(toast(page, ui.toast.teamChanged("Team A"))).toBeVisible();
    await expect(detail.getByText(correct.history.change(correct.history.noTeam, "Team A"))).toBeVisible();
  });

  await test.step("a day that is over is refused before it is sent", async () => {
    await detail.getByRole("button", { name: ui.defect.schedule, exact: true }).click();
    const date = detail.getByLabel(ui.defect.planned);
    await date.fill("2021-01-05");
    await date.blur();
    await expect(detail.getByText(correct.pastDate)).toBeVisible();
    await date.fill("2099-01-05");
    await date.blur();
    await expect(detail.getByText(correct.history.change(correct.history.noDate, "5 Jan 2099"))).toBeVisible();
    await expectAccessible(page);
  });

  await test.step("file a report with a mistake, and correct it", async () => {
    await detail.getByRole("link", { name: ui.defect.fileReport }).click();
    await page.getByLabel(reportWords.workDone).fill("Ground 4 cm of rail.");
    await page.getByRole("button", { name: reportWords.submit, exact: true }).click();
    const listed = page.getByRole("listitem").filter({ hasText: "Ground 4 cm of rail." });
    await listed.getByRole("link").click();
    await page.getByRole("button", { name: reportWords.correct.action }).click();
    await page.getByLabel(reportWords.workDone).fill("Ground 40 cm of rail.");
    await expectAccessible(page);
    await page.getByRole("button", { name: reportWords.correct.save }).click();
    await expect(toast(page, reportWords.correct.done)).toBeVisible();
    await page.reload();
    const sheet = page.getByRole("article");
    await expect(sheet.getByText("Ground 40 cm of rail.")).toBeVisible();
    await sheet.getByText(reportWords.correct.before).click();
    await expect(sheet.getByText("Ground 4 cm of rail.")).toBeVisible();
    await expectAccessible(page);
  });
});
