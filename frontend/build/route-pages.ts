import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Plugin, Rollup } from "vite";
import { contentSecurityPolicy } from "./csp";
import { prerenderLanding } from "./prerender";
import { NOT_FOUND, ROUTES, type RouteMeta } from "../src/app/route-meta";

interface Options {
  /** Path the site is served from, with a slash at both ends. */
  base: string;
  /** Public address of the site with a slash at the end, or "" when it is not known. */
  siteUrl: string;
}

/** Only the titles go to the browser. Importing the route list there would add all of the landing page copy. */
const TITLES = "virtual:page-titles";

/** Placeholder in index.html. */
const HEAD = /<!-- route-head:.*?-->/s;
const ROOT = '<div id="root"></div>';
/** The policy has to come before anything it applies to. */
const CHARSET = '<meta charset="UTF-8" />';

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Title, description, canonical and link preview tags of one page. */
export function headTags(route: RouteMeta, { base, siteUrl }: Options): string {
  const title = escape(route.title);
  const description = escape(route.description);
  const url = siteUrl && siteUrl + route.path.slice(1);
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    !route.indexed && `<meta name="robots" content="noindex" />`,
    // Previews need absolute addresses, so without a site URL these tags would only be wrong.
    route.indexed && url && `<link rel="canonical" href="${url}" />`,
    route.indexed && url && `<meta property="og:url" content="${url}" />`,
    `<meta property="og:site_name" content="Sikka" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${siteUrl || base}og-image.jpg" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ]
    .filter(Boolean)
    .join("\n    ");
}

/** The files a page needs beyond the entry, so the browser asks for them at once and not one after the other. */
export function pageFiles(bundle: Rollup.OutputBundle, modules: string[]): { scripts: string[]; styles: string[] } {
  const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
  const needed = new Set<string>();
  const add = (fileName: string) => {
    const chunk = chunks.find((item) => item.fileName === fileName);
    if (!chunk || needed.has(fileName)) return;
    needed.add(fileName);
    chunk.imports.forEach(add);
  };
  const entry = chunks.find((chunk) => chunk.isEntry);
  if (entry) add(entry.fileName);
  const loadedAnyway = new Set(needed);

  for (const module of modules) {
    // Not facadeModuleId: it is empty when something else, such as a map that loads later, shares code with the page.
    const chunk = chunks.find(({ moduleIds }) =>
      moduleIds.some((id) => id.replace(/\\/g, "/").endsWith(`/src/${module}`)),
    );
    if (!chunk) throw new Error(`No file in the build has src/${module}: check src/app/route-meta.ts`);
    add(chunk.fileName);
  }
  const scripts = [...needed].filter((fileName) => !loadedAnyway.has(fileName));
  const styles = scripts.flatMap((fileName) => [
    ...((bundle[fileName] as Rollup.OutputChunk).viteMetadata?.importedCss ?? []),
  ]);
  return { scripts, styles };
}

const LAYOUT = "app/layout/app-layout.tsx";
const WITHOUT_LAYOUT = ["/", "/login", NOT_FOUND.path];

/**
 * Writes one HTML file per route, so a shared link opens with status 200 and shows its own title and preview, and a
 * 404.html that static hosts serve for everything else. "/map" becomes map.html: GitHub Pages, nginx (nginx.conf) and
 * `vite preview` all find it without adding a slash to the address.
 */
export function routePages(options: Options & { apiUrl: string }): Plugin {
  let mode = "production";
  let isForNode = false;
  return {
    name: "sikka:route-pages",
    configResolved: (config) => {
      mode = config.mode;
      isForNode = Boolean(config.build.ssr);
    },
    resolveId: (id) => (id === TITLES ? `\0${TITLES}` : undefined),
    load: (id) => {
      if (id !== `\0${TITLES}`) return;
      const titles = Object.fromEntries([...ROUTES, NOT_FOUND].map(({ path: route, title }) => [route, title]));
      return `export default ${JSON.stringify(titles)}`;
    },
    transformIndexHtml: {
      order: "pre",
      // In a build the placeholder stays until the files are written below.
      handler: (html, context) => (context.server ? html.replace(HEAD, () => headTags(ROUTES[0], options)) : html),
    },
    async writeBundle({ dir }, bundle) {
      // The second build, made by prerenderLanding() below.
      if (isForNode) return;
      const output = dir!;
      const source = await readFile(path.join(output, "index.html"), "utf8");
      if (!HEAD.test(source)) this.error("index.html has no route-head placeholder");
      for (const part of [ROOT, CHARSET]) if (!source.includes(part)) this.error(`index.html has no ${part}`);
      const policy = contentSecurityPolicy(source, options.apiUrl);
      const template = source.replace(CHARSET, () => `${CHARSET}\n    ${policy}`);
      const landing = await prerenderLanding(mode);
      if (landing.includes("<script")) this.error("The prerendered page has a script that its policy would block");

      const write = async (route: RouteMeta, file: string) => {
        const modules = WITHOUT_LAYOUT.includes(route.path) ? [route.page] : [LAYOUT, route.page];
        const { scripts, styles } = pageFiles(bundle, modules);
        const head = [
          headTags(route, options),
          ...scripts.map((name) => `<link rel="modulepreload" crossorigin href="${options.base}${name}" />`),
          ...styles.map((name) => `<link rel="stylesheet" crossorigin href="${options.base}${name}" />`),
        ].join("\n    ");
        const target = path.join(output, file);
        await mkdir(path.dirname(target), { recursive: true });
        const html = template.replace(HEAD, () => head);
        await writeFile(
          target,
          route.path === "/" ? html.replace(ROOT, () => `<div id="root">${landing}</div>`) : html,
        );
      };

      for (const route of ROUTES) await write(route, route.path === "/" ? "index.html" : `${route.path.slice(1)}.html`);
      await write(NOT_FOUND, "404.html");
    },
  };
}
