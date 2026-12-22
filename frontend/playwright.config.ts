import { defineConfig, devices } from "@playwright/test";
import path from "node:path";
import { OUTPUT } from "./e2e/support/environment";

const isCI = Boolean(process.env.CI);

/** Browser tests of the production build with the real API and a real MongoDB. See docs/testing.md. */
export default defineConfig({
  testDir: "e2e",
  // Not *.spec.ts or *.test.ts, which Vitest would pick up.
  testMatch: "*.e2e.ts",
  globalSetup: "./e2e/support/global-setup.ts",
  outputDir: path.join(OUTPUT, "results"),
  reporter: [[isCI ? "github" : "list"], ["html", { open: "never", outputFolder: path.join(OUTPUT, "report") }]],
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  fullyParallel: true,
  workers: isCI ? 2 : 3,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: { trace: "retain-on-failure" },
  projects: [
    {
      name: "desktop",
      testIgnore: "*speed*",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    { name: "phone", testIgnore: "*speed*", use: devices["Pixel 7"] },
    // Alone and last: other pages loading at the same time would be part of the measurement.
    { name: "speed", testMatch: "*speed.e2e.ts", dependencies: ["desktop", "phone"], use: devices["Pixel 7"] },
  ],
});
