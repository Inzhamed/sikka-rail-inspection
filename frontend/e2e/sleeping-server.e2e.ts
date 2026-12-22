import { landing } from "../src/content/landing";
import { ui } from "../src/content/ui";
import { environment } from "./support/environment";
import {
  boxLabels,
  defectDetail,
  expect,
  expectAccessible,
  openFromMenu,
  sampleRecords,
  test,
} from "./support/fixtures";

test("the demo works while the server sleeps, and keeps its place when the server answers", async ({
  page,
  problems,
}) => {
  problems.expect(/ERR_CONNECTION_REFUSED/);
  const api = `${environment().apiUrl}/**`;
  await page.route(api, (route) => route.abort("connectionrefused"));

  await test.step("stored result of a test photo", async () => {
    await page.goto("");
    await page.getByRole("button", { name: landing.hero.primary }).first().click();
    await page
      .getByRole("button", { name: ui.inspect.sampleFrame("Rail joint"), exact: true })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: ui.verdict.joint.title(ui.classes.Joint.name) })).toBeVisible();
    await expect(boxLabels(page)).toBeVisible();
    await expect(page.getByText(ui.inspect.storedLabel)).toBeVisible();
  });

  const starting = page.getByRole("status").getByText(ui.server.starting);
  await test.step("stored records, and the page says why", async () => {
    await openFromMenu(page, ui.nav.defects);
    await expect(starting.or(page.getByText(ui.server.startingWithRecords)).filter({ visible: true })).toBeVisible();
    await expect(page.getByText(ui.defects.count(sampleRecords.length, sampleRecords.length))).toBeVisible();
    await openFromMenu(page, ui.nav.map);
    await expectAccessible(page);
  });

  const list = page.getByRole("list", { name: ui.map.listLabel });
  const open = sampleRecords.filter(({ status }) => status !== "resolved");
  await expect(list.getByRole("listitem")).toHaveCount(open.length);
  await list.getByRole("button").first().click();
  // Worst first.
  const detail = defectDetail(page, sampleRecords.find(({ severity }) => severity === "critical")!.displayName);
  const photo = detail.getByRole("img", { name: ui.inspect.photoAlt("Squat") });
  await expect(photo).toHaveAttribute("src", /\/samples\//);
  const address = page.url();

  await test.step("the server answers", async () => {
    await page.unroute(api);
    // A photo from the server, so the record on screen is the live one.
    await expect(photo).toHaveAttribute("src", /\/api\/images\//, { timeout: 15_000 });
    await expect(photo).toHaveJSProperty("complete", true);
    await expect(page.getByText(ui.server.starting)).toHaveCount(0);
    expect(page.url()).toBe(address);
    await expect(detail).toBeVisible();
  });
});
