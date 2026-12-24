# Sikka web app

React 18, TypeScript, Vite, Tailwind CSS, TanStack Query and Leaflet. Needs Node 24 or later: the npm of older versions reads the lock file differently.

```bash
npm ci
npm run dev          # http://localhost:5173, expects the API on http://localhost:8000/api
```

| Command                                               | What it does                                                                                               |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`, `npm run lint`, `npm run format` | TypeScript, ESLint, Prettier                                                                               |
| `npm test`                                            | Vitest, Testing Library and axe against a fake API (`src/test/server.ts`)                                  |
| `npm run build`, then `npm run size`                  | Production build, then its size against the budget in `scripts/size.mjs`                                   |
| `npm run e2e`                                         | Browser tests of the production build with the real API and MongoDB: [docs/testing.md](../docs/testing.md) |
| `npm run types:generate`                              | API types from `../backend/openapi.json`. `types:check` fails when they are out of date                    |

In development, `/dev/components` shows every shared component in every state.

## Structure

| Folder           | Contents                                                       |
| ---------------- | -------------------------------------------------------------- |
| `src/app`        | Routes, layout, session, server status, theme, scroll position |
| `src/features`   | One folder per screen, with its own `queries.ts`               |
| `src/components` | Shared pieces. `ui/` holds the shadcn files that are in use    |
| `src/content`    | Every word on screen, page titles and descriptions             |
| `src/lib`        | API client and logic without React                             |
| `src/styles`     | Colours (`tokens.css`), font, map                              |
| `build`          | Vite plugins and scripts, see "The build"                      |
| `e2e`            | Browser tests                                                  |

Three rules hold the design together:

- Severity and status words, order, colours and shapes come from `lib/severity.ts` and nowhere else.
- Warm colours mean that someone has to repair something. Errors and delete buttons are ink.
- Data goes through `useResource` and `<QueryState>`, so a failed request never looks like an empty list.

Three helpers replace something a browser does badly here:

- `lib/storage.ts` for `localStorage` and `sessionStorage`, which throw when a visitor blocks them.
- `app/load-chunk.ts` for files loaded on demand. When one is missing it reloads the page only if the site answers. For a
  part of an open page (`loadPart`), it also never does so while something is being typed.
- `app/scroll-position.ts` for going back to the same place, because the browser tries before React has drawn the page.

## When the server sleeps

The free server needs about a minute to start. `app/server-monitor.ts` follows it (`checking`, `waking`, `ready`,
`offline`). Until it is ready, demo visitors see the records in `public/samples/demo.json`, with their dates moved to
today, and hooks return `isStored: true`. Staff never see sample records. Actions wait with `useEnsureReady()`.

## The build

`npm run build` does more than bundle:

- **One HTML file per route** (`build/route-pages.ts`), so a shared link answers 200 with its own title and preview, and
  preloads the files of its page. Everything unknown is `404.html`, which starts the app too.
- **The landing page is prerendered** (`build/prerender.ts`, `src/prerender.tsx`) into `index.html`. It is readable
  before any script has loaded, and React then takes over the same markup. So its first render must not depend on the
  browser: no `window`, no stored session, no theme.
- **A Content Security Policy** (`build/csp.ts`) in a `<meta>` tag, because GitHub Pages cannot send headers. It allows
  the site itself, the API of `VITE_API_URL`, the map tiles, and the theme script by its hash. To load something from
  another address, add it there. The development server has no policy, so check with `npm run e2e`.
- **The scores** on the landing page come from `../ml/results/summary.json` (`build/landing-data.ts`). The Docker image
  is built without that folder, so the build keeps a copy in `src/content/scores.gen.json`. Commit it when it changes.

Two scripts in `build/images` draw pictures that are committed. Run them by hand:

| Script             | Draws                                                      | Run it after a change to                 |
| ------------------ | ---------------------------------------------------------- | ---------------------------------------- |
| `draw-network.ts`  | `src/assets/rail-network.svg`, the map on the landing page | `public/rail-network.geojson`            |
| `social-image.tsx` | `public/og-image.jpg`, the preview of a shared link        | the name plate, the headline, the photos |

```bash
npx vite-node build/images/draw-network.ts
CHROME="path/to/chrome" npx vite-node build/images/social-image.tsx
```

## Add a screen

1. Create `src/features/<name>/<name>-page.tsx` with a default export that starts with `<PageHeader>`.
2. Add it to `src/app/pages.ts` and give it a route in `src/app/app.tsx`.
3. Add its title and description to `src/app/route-meta.ts`. The build then writes `<name>.html`.
4. Link to it in `src/app/layout/sidebar.tsx`.

## Settings at build time

| Variable         | Meaning                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| `VITE_API_URL`   | Address of the API, ending in `/api`                                                               |
| `VITE_BASE_PATH` | Path of the site, `/sikka-rail-inspection/` on GitHub Pages                                        |
| `VITE_SITE_URL`  | Public address of the site, for link previews. The build stops if it is set without `VITE_API_URL` |
| `VITE_REPO_URL`  | Address of the code                                                                                |

The font is DINish (SIL OFL 1.1), cut down to English and French by `scripts/subset_font.py`.
