import { ui } from "../src/content/ui";
import { environment } from "./support/environment";
import { defectDetail, expect, pageTitle, saveFinding, signIn, test, toast } from "./support/fixtures";

const PASSWORD = "a-long-test-password";

test("a technician with an old screen does not undo a colleague's work", async ({
  page,
  newVisitor,
  request,
  problems,
}, testInfo) => {
  const { apiUrl, admin } = environment();
  const run = `${testInfo.project.name}-${testInfo.retry}-${testInfo.repeatEachIndex}`;
  const login = await request.post(`${apiUrl}/auth/login`, { data: admin });
  const headers = { Authorization: `Bearer ${(await login.json()).accessToken}` };
  const [mine, theirs] = ["first", "second"].map((who) => ({ email: `${who}-${run}@example.com`, password: PASSWORD }));
  for (const account of [mine, theirs]) {
    const data = { ...account, name: account.email, role: "technician" };
    expect((await request.post(`${apiUrl}/users`, { headers, data })).status()).toBe(201);
  }

  const colleague = await newVisitor();
  for (const [person, account] of [[page, mine] as const, [colleague, theirs] as const]) {
    await person.goto(`${environment().siteUrl}login`);
    await signIn(person, account);
    await expect(pageTitle(person, ui.map.title)).toBeVisible();
  }

  await page.goto("inspect?sample=squats-1");
  const id = await saveFinding(page);
  const name = ui.classes.Squats.name;
  const schedule = defectDetail(page, name).getByRole("button", { name: ui.defect.schedule, exact: true });
  await expect(schedule).toBeVisible();

  await colleague.goto(`${environment().siteUrl}map?defect=${id}`);
  await defectDetail(colleague, name).getByRole("button", { name: ui.defect.start, exact: true }).click();
  await expect(toast(colleague, ui.toast.repairStarted)).toBeVisible();

  // The browser reports every refused request in its console.
  problems.expect(/status of 409/);
  await schedule.click();
  await expect(defectDetail(page, name).getByText(ui.errors.changedByColleague)).toBeVisible();
  await expect(schedule).toHaveCount(0);

  const saved = await request.get(`${apiUrl}/defects/${id}`, { headers });
  expect((await saved.json()).status).toBe("in-progress");
});
