import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { landing } from "../src/content/landing";
import { ui } from "../src/content/ui";
import { strings } from "../src/features/inspect/strings";
import { withExif } from "../src/test/exif";
import {
  chooseFile,
  defectDetail,
  expect,
  expectAccessible,
  openDemo,
  pageTitle,
  samplePhoto,
  saveFinding,
  test,
} from "./support/fixtures";

const sample = readFileSync(samplePhoto("squats-1.jpg"));
const camera = { lat: 36.19123, lng: 5.41321, takenAt: "2026:11:30 14:05:09", offset: "+01:00" };

/** A photo as large as a phone's, so the browser makes a smaller copy, which has lost the camera's data. */
async function phonePhoto(page: Page) {
  const large = await page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 3000;
      canvas.getContext("2d")!.drawImage(image, 0, 0, 3000, 3000);
      return canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
    },
    `data:image/jpeg;base64,${sample.toString("base64")}`,
  );
  const buffer = Buffer.from(withExif(camera, { jpeg: Buffer.from(large, "base64") }));
  return { name: "phone.jpg", mimeType: "image/jpeg", buffer };
}

/** By the menu, as a visitor does. Loading an address again would start over: the photo is kept in memory only. */
async function follow(page: Page, link: string, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: ui.nav.openMenu }).click();
  await page.getByRole("navigation", { name: ui.nav.label }).getByRole("link", { name: link }).click();
}

test("an inspection is still there after the back button, and its place and date come from the photo", async ({
  page,
  isMobile,
}) => {
  const note = page.getByLabel(ui.inspect.note);
  const squat = page.getByRole("heading", { name: ui.verdict.damage.title(ui.classes.Squats.name) });
  const openInspect = () => follow(page, ui.nav.inspect, isMobile);
  let sent = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/analyses")) sent++;
  });

  await openDemo(page);
  await openInspect();

  await test.step("the form is filled in from the photo", async () => {
    await chooseFile(page, ui.inspect.chooseFile, await phonePhoto(page));
    await expect(squat).toBeFocused({ timeout: 20_000 });
    await expect(page.getByLabel(ui.inspect.latitude)).toHaveValue("36.19123");
    await expect(page.getByLabel(ui.inspect.longitude)).toHaveValue("5.41321");
    await expect(page.getByText(strings.placeFromPhoto)).toBeVisible();
    await expect(page.getByText(strings.dateFromPhoto)).toBeVisible();
    await note.fill("Near the bridge");
  });

  await test.step("back to the map, then to Inspect again", async () => {
    await page.goBack();
    await expect(pageTitle(page, ui.map.title)).toBeVisible();
    await openInspect();
    await expect(page.getByText(strings.stillHere)).toBeVisible();
    await expect(squat).toBeVisible();
    await expect(note).toHaveValue("Near the bridge");
    await expect(page.getByLabel(ui.inspect.latitude)).toHaveValue("36.19123");
    expect(sent).toBe(1);
    await expectAccessible(page);
  });

  await test.step("saved with the place and the date of the photo", async () => {
    await saveFinding(page);
    const detail = defectDetail(page, ui.classes.Squats.name);
    await expect(detail.getByText("36.19123, 5.41321")).toBeVisible();
    await expect(detail.getByText(ui.defect.photoTaken)).toBeVisible();
    await expect(detail.getByText(/^30 Nov 2026, \d\d:05$/)).toBeVisible();
    // On a phone the defect covers the menu.
    await detail.getByRole("button", { name: ui.common.close }).click();
    await openInspect();
    await expect(page.getByRole("button", { name: ui.inspect.chooseFile })).toBeVisible();
  });
});

test("a photo can be discarded, and closing the tab on a typed note asks first", async ({ page, isMobile }) => {
  await openDemo(page);
  await page.goto("inspect?sample=joint-1");
  const questions: string[] = [];
  page.on("dialog", (dialog) => {
    questions.push(dialog.type());
    void dialog.accept();
  });
  await page.getByLabel(ui.inspect.note).click();
  await page.keyboard.type("Loose bolt");
  await page.reload();
  await expect.poll(() => questions).toEqual(["beforeunload"]);

  await chooseFile(page, landing.hero.secondary, samplePhoto("squats-1.jpg"));
  await expect(page.getByLabel(ui.inspect.latitude)).toHaveValue("", { timeout: 20_000 });
  await follow(page, ui.nav.map, isMobile);
  await expect(pageTitle(page, ui.map.title)).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: strings.discard }).click();
  await expect(page.getByRole("button", { name: ui.inspect.chooseFile })).toBeVisible();
  await expect(pageTitle(page, ui.inspect.title)).toBeFocused();
});
