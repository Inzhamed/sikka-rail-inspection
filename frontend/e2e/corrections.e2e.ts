import { correct } from "../src/content/correct";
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
    await page.getByRole("radio", { name: new RegExp(ui.classes.Squats.explanation.slice(0, 20)) }).check();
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
