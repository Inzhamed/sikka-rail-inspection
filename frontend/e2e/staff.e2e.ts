import { ui } from "../src/content/ui";
import { environment } from "./support/environment";
import {
  defectDetail,
  expect,
  expectAccessible,
  openFromMenu,
  pageTitle,
  saveFinding,
  signIn,
  test,
  toast,
} from "./support/fixtures";

const PASSWORD = "a-long-test-password";
const NEW_PASSWORD = "another-long-test-password";

test("an admin adds a technician, deletes a defect and changes the password", async ({
  page,
  request,
  problems,
}, testInfo) => {
  const { apiUrl, admin } = environment();
  // An admin of its own, because the password changes. The name keeps repeated and parallel runs apart.
  const run = `${testInfo.project.name}-${testInfo.retry}-${testInfo.repeatEachIndex}`;
  const me = { email: `admin-${run}@example.com`, password: PASSWORD };
  const login = await request.post(`${apiUrl}/auth/login`, { data: admin });
  const created = await request.post(`${apiUrl}/users`, {
    headers: { Authorization: `Bearer ${(await login.json()).accessToken}` },
    data: { ...me, name: `Admin ${run}`, role: "admin" },
  });
  expect(created.status()).toBe(201);

  await page.goto("login");
  await expectAccessible(page);
  await signIn(page, me);
  await expect(pageTitle(page, ui.map.title)).toBeVisible();

  await test.step("add a technician", async () => {
    await openFromMenu(page, ui.nav.users);
    await page.getByRole("button", { name: ui.users.add }).click();
    const dialog = page.getByRole("dialog", { name: ui.users.add });
    await dialog.getByLabel(ui.users.name).fill(`Technician ${run}`);
    await dialog.getByLabel(ui.users.email).fill(`technician-${run}@example.com`);
    await dialog.getByLabel(ui.users.password).fill(PASSWORD);
    await expectAccessible(page);
    await dialog.getByRole("button", { name: ui.users.save }).click();
    await expect(toast(page, ui.toast.userAdded)).toBeVisible();
    const row = page.getByRole("listitem").filter({ hasText: `technician-${run}@example.com` });
    await expect(row).toContainText(ui.users.roles.technician);
  });

  await test.step("delete a defect", async () => {
    await page.goto("inspect?sample=ssquats-1");
    const id = await saveFinding(page);
    const detail = defectDetail(page, ui.classes.SSquats.name);
    await detail.getByRole("button", { name: ui.defect.delete }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: ui.confirm.deleteDefect.confirm }).click();
    await expect(toast(page, ui.toast.defectDeleted)).toBeVisible();
    await expect(page).toHaveURL(/\/map$/);
    await expect(page.locator(`[id$="${id}"]`)).toHaveCount(0);
  });

  await test.step("change the password, which ends the session", async () => {
    // The session has ended by then, and wrong details are refused the same way.
    problems.expect(/status of 401/);
    await openFromMenu(page, ui.nav.settings);
    await expectAccessible(page);
    await page.getByLabel(ui.settings.currentPassword).fill(PASSWORD);
    await page.getByLabel(ui.settings.newPassword, { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel(ui.settings.confirmPassword).fill(NEW_PASSWORD);
    await page.getByRole("button", { name: ui.settings.changePassword }).click();
    await expect(page.getByText(ui.login.passwordChanged)).toBeVisible();

    await signIn(page, me);
    await expect(page.getByText(ui.login.wrongCredentials)).toBeVisible();
    await signIn(page, { ...me, password: NEW_PASSWORD });
    await expect(pageTitle(page, ui.settings.title)).toBeVisible();
  });
});
