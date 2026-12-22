import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const WEB = path.resolve(import.meta.dirname, "..");

/**
 * The landing page as HTML. It is built a second time for Node, with the same settings, so the addresses of its
 * pictures are the ones of the real build.
 */
export async function prerenderLanding(mode: string): Promise<string> {
  // Not at the top: tests import this file, and Vite refuses to load in their browser-like environment.
  const { build } = await import("vite");
  // Inside the project, where Node finds the packages the code imports.
  const outDir = await mkdtemp(path.join(WEB, "node_modules/.prerender-"));
  try {
    await build({
      root: WEB,
      mode,
      logLevel: "warn",
      build: { ssr: "src/prerender.tsx", outDir, minify: false, copyPublicDir: false },
    });
    const { render } = await import(pathToFileURL(path.join(outDir, "prerender.js")).href);
    return await render();
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}
