import { expect, test } from "@playwright/test";
import { environment } from "./support/environment";

const MAX_LCP_MS = 2_500;
const MAX_CLS = 0.05;

/** A mid-range phone on a slow 4G connection, the same numbers as Lighthouse. */
const SLOW_4G = { offline: false, latency: 150, downloadThroughput: (1.6e6 / 8) * 0.9, uploadThroughput: 0.75e6 / 8 };
const CPU_SLOWDOWN = 4;

test("the landing page is quick and does not move on a slow phone", async ({ page }) => {
  const browser = await page.context().newCDPSession(page);
  await browser.send("Network.enable");
  await browser.send("Network.emulateNetworkConditions", SLOW_4G);
  await browser.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
  await page.addInitScript(() => {
    const measured = { lcp: 0, element: "", cls: 0, moved: [] as string[] };
    Object.assign(window, { measured });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { element?: Element })[]) {
        measured.lcp = entry.startTime;
        measured.element = entry.element?.outerHTML.slice(0, 120) ?? "";
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node?: Element }[] };
      for (const entry of list.getEntries() as Shift[]) {
        if (entry.hadRecentInput) continue;
        // All of them together, which is stricter than the worst five seconds that browsers report.
        measured.cls += entry.value;
        measured.moved.push(...entry.sources.map(({ node }) => node?.outerHTML?.slice(0, 120) ?? "text"));
      }
    }).observe({ type: "layout-shift", buffered: true });
  });

  await page.goto(environment().siteUrl, { waitUntil: "networkidle" });
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 600) {
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(100);
  }

  const measured = await page.evaluate(
    () => (window as unknown as { measured: { lcp: number; element: string; cls: number; moved: string[] } }).measured,
  );
  const summary = `LCP ${Math.round(measured.lcp)} ms, CLS ${measured.cls.toFixed(3)}`;
  test.info().annotations.push({ type: "measured", description: summary });
  console.log(summary);
  expect(measured.lcp, "no largest contentful paint was reported").toBeGreaterThan(0);
  expect(measured.lcp, measured.element).toBeLessThanOrEqual(MAX_LCP_MS);
  expect(measured.cls, measured.moved.join("\n")).toBeLessThanOrEqual(MAX_CLS);
});
