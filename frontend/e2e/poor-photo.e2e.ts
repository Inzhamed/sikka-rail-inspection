import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { photoWarning } from "../src/content/photo-problems";
import { ui } from "../src/content/ui";
import { chooseFile, expect, expectAccessible, openDemo, samplePhoto, saveFinding, test } from "./support/fixtures";

/** A test photo with the grain of a small sensor at night. The same grain every time. */
async function grainyPhoto(page: Page, id: string) {
  const grainy = await page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [image.width, image.height];
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      let seed = 1;
      const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
      for (let i = 0; i < pixels.data.length; i += 4) {
        const grain = 20 * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
        for (const channel of [0, 1, 2]) pixels.data[i + channel] += grain;
      }
      context.putImageData(pixels, 0, 0);
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    },
    `data:image/jpeg;base64,${readFileSync(samplePhoto(`${id}.jpg`)).toString("base64")}`,
  );
  return { name: "grainy.jpg", mimeType: "image/jpeg", buffer: Buffer.from(grainy, "base64") };
}

test("a grainy photo comes with a warning, which stays with what is saved", async ({ page }) => {
  const warning = photoWarning(["noisy"])!;
  await openDemo(page);
  await page.goto("inspect");

  await test.step("a good photo has no warning", async () => {
    await chooseFile(page, ui.inspect.chooseFile, samplePhoto("squats-1.jpg"));
    await expect(page.getByText(ui.verdict.damage.body)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/^The photo is /)).toHaveCount(0);
  });

  await test.step("the same photo with grain", async () => {
    await chooseFile(page, ui.inspect.changePhoto, await grainyPhoto(page, "squats-1"));
    await expect(page.getByText(warning)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { name: /^Possible squat/ })).toBeVisible();
    await expect(page.getByText(ui.verdict.damage.body)).toHaveCount(0);
    await expectAccessible(page);
  });

  await test.step("saved", async () => {
    await page.getByLabel(ui.inspect.latitude).fill("36.19");
    await page.getByLabel(ui.inspect.longitude).fill("5.41");
    await saveFinding(page);
    // Whatever the model calls it: grain can also turn one kind of damage into another.
    await expect(page.getByRole("article").getByText(warning)).toBeVisible();
    await expectAccessible(page);
  });
});
