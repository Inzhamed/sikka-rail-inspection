import react from "@vitejs/plugin-react-swc";
import path from "node:path";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { landingData } from "./build/landing-data";
import { routePages } from "./build/route-pages";

const withSlash = (url: string) => url.replace(/\/*$/, "/");

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, __dirname, "VITE_");
  // "/" locally, /sikka-rail-inspection/ on GitHub Pages.
  const base = withSlash(env.VITE_BASE_PATH || "/");
  const siteUrl = env.VITE_SITE_URL ? withSlash(env.VITE_SITE_URL) : "";

  // The same default as src/lib/api/client.ts.
  const apiUrl = env.VITE_API_URL || "http://localhost:8000/api";

  if (command === "build" && siteUrl && !env.VITE_API_URL) {
    throw new Error("VITE_SITE_URL is set but VITE_API_URL is not: the published site would have no API to call.");
  }

  return {
    base,
    plugins: [react(), landingData(), routePages({ base, siteUrl, apiUrl })],
    server: { port: 5173 },
    resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
    build: {
      target: "es2022",
      // Slower than esbuild and about 3% smaller, on every file.
      minify: "terser",
      // Without the polyfill, a browser too old for modulepreload only loses the head start.
      modulePreload: { polyfill: false },
    },
    test: {
      environment: "./src/test/environment.ts",
      setupFiles: "./src/test/setup.ts",
      css: false,
      // Above the 10 s that queries wait, so a failure shows the page and not only "timed out".
      testTimeout: 30_000,
      restoreMocks: true,
    },
  };
});
