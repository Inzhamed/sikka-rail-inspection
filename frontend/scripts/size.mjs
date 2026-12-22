/**
 * Compares the gzip size of a build with its budget: `npm run build && npm run size`.
 *
 * Each page's own HTML names the files it needs, so the numbers are what a visitor downloads on a first visit.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";

const DIST = process.argv[2] ?? "dist";

/** Kilobytes (1000 bytes), gzip, fonts as they are. */
const BUDGETS = [
  // What every page shares.
  { page: "all pages", type: "js", limit: 90 },
  { page: "all pages", type: "css", limit: 14 },
  { page: "all pages", type: "woff2", limit: 45 },
  // Everything a page needs, the shared files included.
  { page: "index.html", type: "js", limit: 120 },
  { page: "inspect.html", type: "js", limit: 190 },
  { page: "map.html", type: "js", limit: 260 },
  { page: "map.html", type: "css", limit: 18 },
];

const filesOf = async (page) => {
  const html = await readFile(path.join(DIST, page), "utf8");
  return new Set([...html.matchAll(/(?:src|href)="[^"]*\/(assets\/[^"]+)"/g)].map((match) => match[1]));
};

const size = async (file) => {
  const content = await readFile(path.join(DIST, file));
  return file.endsWith(".woff2") ? content.length : gzipSync(content).length;
};

const pages = {};
for (const name of await readdir(DIST)) if (name.endsWith(".html")) pages[name] = await filesOf(name);
pages["all pages"] = Object.values(pages).reduce((shared, files) => shared.intersection(files));

let failed = false;
for (const { page, type, limit } of BUDGETS) {
  const sizes = await Promise.all([...pages[page]].filter((file) => file.endsWith(`.${type}`)).map(size));
  const total = sizes.reduce((sum, bytes) => sum + bytes, 0) / 1000;
  const over = total > limit || sizes.length === 0;
  failed ||= over;
  console.log(
    `${over ? "OVER" : "ok  "}  ${`${page} ${type}`.padEnd(16)} ${total.toFixed(1).padStart(6)} / ${limit} kB`,
  );
}
process.exitCode = failed ? 1 : 0;
