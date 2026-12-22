import { readFileSync } from "node:fs";
import { landing } from "../src/content/landing";
import { ui } from "../src/content/ui";
import {
  boxLabels,
  chooseFile,
  defectDetail,
  expect,
  expectAccessible,
  samplePhoto,
  saveFinding,
  test,
} from "./support/fixtures";

const jpeg = readFileSync(samplePhoto("squats-1.jpg"));

test("a visitor inspects a photo of their own, after two files that cannot work", async ({ page }) => {
  await page.goto("");
  await page.getByRole("button", { name: landing.hero.secondary }).first().click();

  await test.step("a file that is not a photo", async () => {
    // The name and the type of a photo: only opening it shows what it is.
    await chooseFile(page, ui.inspect.chooseFile, {
      name: "rail.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("no"),
    });
    await expect(page.getByText(ui.errors.photo.notAPhoto)).toBeVisible();
    await expectAccessible(page);
  });

  await test.step("a file that is too large", async () => {
    // A valid photo of 640 pixels with 11 MB behind it, so the browser cannot make it smaller first.
    const buffer = Buffer.concat([jpeg, Buffer.alloc(11 * 1024 * 1024)]);
    await chooseFile(page, ui.inspect.chooseFile, { name: "rail.jpg", mimeType: "image/jpeg", buffer });
    await expect(page.getByText(ui.errors.photo.tooLarge(10))).toBeVisible();
    await expect(page.getByText(ui.errors.photo.notAPhoto)).toHaveCount(0);
  });

  await test.step("a colour photo: the rail is found, then the joint on it", async () => {
    await chooseFile(page, ui.inspect.chooseFile, samplePhoto("field-1.jpg"));
    await expect(page.getByRole("heading", { name: ui.verdict.joint.title(ui.classes.Joint.name) })).toBeFocused({
      timeout: 20_000,
    });
    await expect(boxLabels(page)).toHaveText(/^Rail joint \d+%$/);
    await expect(page.getByText(ui.errors.photo.tooLarge(10))).toHaveCount(0);
    // Live, not stored.
    await expect(page.getByText(ui.inspect.storedLabel)).toHaveCount(0);
    await expectAccessible(page);
  });

  await test.step("save it, with the place typed the French way", async () => {
    await page.getByRole("button", { name: ui.inspect.saveJoint, exact: true }).click();
    await expect(page.getByText(ui.inspect.locationMissing)).toBeVisible();
    await page.getByLabel(ui.inspect.latitude).fill("36,19");
    await page.getByLabel(ui.inspect.longitude).fill("5,41");
    await saveFinding(page, true);
    const detail = defectDetail(page, ui.classes.Joint.name);
    await expect(detail.getByText("36.19000, 5.41000")).toBeVisible();
    await expect(detail.getByText(ui.severity.low, { exact: true }).first()).toBeVisible();
  });
});
