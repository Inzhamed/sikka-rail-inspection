import { spawn } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { BASE_PATH, OUTPUT } from "./environment";

const WEB = path.resolve(import.meta.dirname, "../..");
/** A folder for this run alone, so two runs at the same time do not serve each other's files. */
const DIST = path.join(OUTPUT, `site-${process.pid}`);

export const deleteSite = () => rm(DIST, { recursive: true, force: true });

/** The same command as for a release, with the base path of GitHub Pages. */
export async function buildSite(apiUrl: string): Promise<void> {
  const vite = path.join(WEB, "node_modules/vite/bin/vite.js");
  const build = spawn(process.execPath, [vite, "build", "--outDir", DIST, "--emptyOutDir", "--logLevel", "warn"], {
    cwd: WEB,
    stdio: ["ignore", "inherit", "inherit"],
    env: {
      ...process.env,
      NODE_ENV: "production",
      VITE_API_URL: apiUrl,
      VITE_BASE_PATH: BASE_PATH,
      VITE_SITE_URL: "",
      VITE_REPO_URL: "",
    },
  });
  const code = await new Promise((resolve, reject) => build.once("error", reject).once("close", resolve));
  if (code !== 0) throw new Error(`vite build failed with code ${code}`);
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".geojson": "application/geo+json",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};
const COMPRESSED = [".html", ".js", ".css", ".json", ".geojson", ".svg"];

/**
 * Serves the build the way GitHub Pages does: /map is map.html, the folder without its slash is redirected, and
 * everything unknown is 404.html with status 404.
 * `vite preview` answers unknown addresses with the start page and status 200, which would hide a missing file.
 */
export async function serveSite(): Promise<Server> {
  const read = async (name: string) => {
    const file = path.join(DIST, name);
    // Never outside the build, whatever the address says.
    if (!file.startsWith(DIST + path.sep)) return null;
    const content = await readFile(file).catch(() => null);
    return content && { content, type: path.extname(file) };
  };

  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, "http://site");
    if (`${pathname}/` === BASE_PATH) return void response.writeHead(301, { Location: BASE_PATH }).end();
    const name = pathname.startsWith(BASE_PATH) ? decodeURIComponent(pathname.slice(BASE_PATH.length)) : null;
    const found = name === null ? null : ((await read(name || "index.html")) ?? (await read(`${name}.html`)));
    const { content, type } = found ?? (await read("404.html"))!;
    const compress = COMPRESSED.includes(type) && request.headers["accept-encoding"]?.includes("gzip");
    response.writeHead(found ? 200 : 404, {
      "Content-Type": TYPES[type] ?? "application/octet-stream",
      "Cache-Control": "max-age=600",
      ...(compress && { "Content-Encoding": "gzip" }),
    });
    response.end(compress ? gzipSync(content) : content);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

export const portOf = (server: Server) => (server.address() as AddressInfo).port;
