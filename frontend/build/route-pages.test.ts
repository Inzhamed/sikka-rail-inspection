import type { Rollup } from "vite";
import { expect, it } from "vitest";
import { NOT_FOUND, ROUTES } from "../src/app/route-meta";
import { headTags, pageFiles } from "./route-pages";

const site = { base: "/sikka/", siteUrl: "https://example.test/sikka/" };
const map = ROUTES.find(({ path }) => path === "/map")!;

it("gives every route its own title and a description that fits a preview", () => {
  expect(new Set(ROUTES.map(({ title }) => title)).size).toBe(ROUTES.length);
  for (const { title, description } of ROUTES) {
    expect(title.length).toBeLessThanOrEqual(60);
    expect(description.length).toBeLessThanOrEqual(160);
  }
});

it("writes absolute addresses for link previews", () => {
  const head = headTags(map, site);
  expect(head).toContain('<link rel="canonical" href="https://example.test/sikka/map" />');
  expect(head).toContain('<meta property="og:image" content="https://example.test/sikka/og-image.jpg" />');
  expect(headTags(ROUTES[0], site)).toContain('href="https://example.test/sikka/"');
});

it("leaves out addresses it does not know, and keeps error pages out of search engines", () => {
  expect(headTags(map, { base: "/", siteUrl: "" })).not.toContain("canonical");
  expect(headTags(NOT_FOUND, site)).toContain("noindex");
  expect(headTags(NOT_FOUND, site)).not.toContain("canonical");
});

it("escapes text", () => {
  expect(headTags({ ...map, title: 'A "b" <c>' }, site)).toContain("<title>A &quot;b&quot; &lt;c&gt;</title>");
});

it("lists what a page needs beyond the entry, and fails for a page that is not in the build", () => {
  const chunk = (fileName: string, imports: string[], moduleId = "", css: string[] = [], isEntry = false) => ({
    type: "chunk",
    fileName,
    imports,
    moduleIds: [moduleId],
    isEntry,
    viteMetadata: { importedCss: new Set(css) },
  });
  const bundle = {
    "entry.js": chunk("entry.js", ["shared.js"], "C:\\web\\src\\main.tsx", [], true),
    "shared.js": chunk("shared.js", []),
    "page.js": chunk("page.js", ["entry.js", "shared.js", "map.js"], "C:\\web\\src\\features\\map\\map-page.tsx"),
    "map.js": chunk("map.js", [], "", ["map.css"]),
  } as unknown as Rollup.OutputBundle;
  expect(pageFiles(bundle, ["features/map/map-page.tsx"])).toEqual({
    scripts: ["page.js", "map.js"],
    styles: ["map.css"],
  });
  expect(() => pageFiles(bundle, ["features/gone.tsx"])).toThrow(/route-meta/);
});
