import { ui } from "../src/content/ui";
import { defectDetail, expect, openDemo, openFromMenu, sampleRecords, saveFinding, test } from "./support/fixtures";

test("a visitor cannot see what another one saved, in the list or by its address", async ({
  page,
  newVisitor,
  problems,
}) => {
  const all = sampleRecords.length;

  await openDemo(page);
  await page.goto("inspect?sample=squats-1");
  await saveFinding(page);
  const address = page.url();
  await expect(defectDetail(page, "Squat")).toBeVisible();
  await page.goto("defects");
  await expect(page.getByText(ui.defects.count(all + 1, all + 1))).toBeVisible();
  await expect(page.getByText(ui.defects.yours)).toHaveCount(1);

  const other = await newVisitor();
  await openDemo(other);
  await openFromMenu(other, ui.nav.defects);
  await expect(other.getByText(ui.defects.count(all, all))).toBeVisible();
  await expect(other.getByText(ui.defects.yours)).toHaveCount(0);

  problems.expect(/status of 404/);
  await other.goto(address);
  await expect(other.getByText(`${ui.errors.failed.loadDefect} ${ui.errors.byStatus[404]}`)).toBeVisible();
  await expect(defectDetail(other, "Squat")).toHaveCount(0);

  // And it is still there for the visitor who saved it.
  await page.goto(address);
  await expect(defectDetail(page, "Squat")).toBeVisible();
});
