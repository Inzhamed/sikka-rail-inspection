import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { correct } from "../src/content/correct";
import { ui } from "../src/content/ui";
import { strings } from "../src/features/inspect/strings";
import {
  chooseFile,
  defectDetail,
  expect,
  expectAccessible,
  openDemo,
  samplePhoto,
  test,
  toast,
} from "./support/fixtures";

/** Two sample photos, one above the other: the model finds the joint in the first and the squat in the second. */
async function photoWithTwoFindings(page: Page) {
  const photos = ["joint-1.jpg", "squats-1.jpg"].map((name) => readFileSync(samplePhoto(name)).toString("base64"));
  const joined = await page.evaluate(async (parts) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 1280 });
    for (const [index, part] of parts.entries()) {
      const image = new Image();
      image.src = `data:image/jpeg;base64,${part}`;
      await image.decode();
      canvas.getContext("2d")!.drawImage(image, 0, index * 640, 640, 640);
    }
    return canvas.toDataURL("image/png").split(",")[1];
  }, photos);
  return { name: "two.png", mimeType: "image/png", buffer: Buffer.from(joined, "base64") };
}

test("one photo gives several records, each with its own repair", async ({ page }) => {
  const { Squats, SSquats, Joint } = ui.classes;
  /** A squat is also the start of a squat cluster, so by the whole name. */
  const link = (name: string) => ({ name: `${name} ${ui.status.pending}`, exact: true });
  const squat = defectDetail(page, Squats.name);
  const joint = defectDetail(page, Joint.name);

  await test.step("save the damage, the joint, and damage the model missed", async () => {
    await openDemo(page);
    await page.goto("inspect");
    await chooseFile(page, ui.inspect.chooseFile, await photoWithTwoFindings(page));
    const found = page.getByRole("group", { name: strings.save.which });
    await expect(found.getByRole("checkbox")).toHaveCount(2, { timeout: 20_000 });
    // The damage, which comes before a joint.
    await expect(found.getByRole("checkbox", { name: Squats.name })).toBeChecked();
    await expect(found.getByRole("checkbox", { name: Joint.name })).not.toBeChecked();
    await found.getByRole("checkbox", { name: Joint.name }).check();
    await page.getByRole("button", { name: correct.missed.action }).click();
    await page.getByRole("checkbox", { name: new RegExp(SSquats.explanation.slice(0, 20)) }).check();
    await page.getByLabel(ui.inspect.latitude).fill("36.19");
    await page.getByLabel(ui.inspect.longitude).fill("5.41");
    await expectAccessible(page);
    const { idle, done } = strings.save.several(3, false);
    await page.getByRole("button", { name: idle, exact: true }).click();
    await expect(toast(page, done)).toBeVisible();
  });

  await test.step("the most urgent one opens and leads to the others", async () => {
    await expect(squat.getByRole("heading", { name: correct.samePhoto.title })).toBeVisible();
    await expect(squat.getByRole("link", link(SSquats.name))).toBeVisible();
    await expectAccessible(page);
    await squat.getByRole("link", link(Joint.name)).click();
    await expect(joint.getByText("36.19000, 5.41000")).toBeVisible();
  });

  await test.step("deleting one leaves the photo to the others", async () => {
    await joint.getByRole("link", link(Squats.name)).click();
    await squat.getByRole("button", { name: ui.defect.delete }).click();
    await expect(page.getByText(correct.samePhoto.deleteKeepsPhoto)).toBeVisible();
    await page.getByRole("alertdialog").getByRole("button", { name: ui.confirm.deleteDefect.confirm }).click();
    await expect(toast(page, ui.toast.defectDeleted)).toBeVisible();
    await page.goBack();
    await expect(joint.getByRole("link", link(SSquats.name))).toBeVisible();
    await expect(joint.getByRole("link", link(Squats.name))).toHaveCount(0);
    const photo = joint.getByRole("img").first();
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  });
});
