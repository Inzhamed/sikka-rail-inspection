# Sikka web app

React 18, TypeScript, Vite, Tailwind CSS, TanStack Query and Leaflet. Needs Node 22.12 or later.

```bash
npm ci
npm run dev          # http://localhost:5173, expects the API on http://localhost:8000/api
```

| Command                                               | What it does                                                                            |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `npm run typecheck`, `npm run lint`, `npm run format` | TypeScript, ESLint, Prettier                                                            |
| `npm test`                                            | Vitest, Testing Library and axe against a fake API (`src/test/server.ts`)               |
| `npm run build`, then `npm run size`                  | Production build, then its size against the budget in `scripts/size.mjs`                |
| `npm run types:generate`                              | API types from `../backend/openapi.json`. `types:check` fails when they are out of date |

In development, `/dev/components` shows every shared component in every state.

## Structure

| Folder           | Contents                                                    |
| ---------------- | ----------------------------------------------------------- |
| `src/app`        | Routes, layout, session, server status, theme               |
| `src/features`   | One folder per screen, with its own `queries.ts`            |
| `src/components` | Shared pieces. `ui/` holds the shadcn files that are in use |
| `src/content`    | Every word on screen, page titles and descriptions          |
| `src/lib`        | API client and logic without React                          |
| `src/styles`     | Colours (`tokens.css`), font, map                           |
| `build`          | Vite plugin that writes one HTML file per route             |

Three rules hold the design together:

- Severity and status words, order, colours and shapes come from `lib/severity.ts` and nowhere else.
- Warm colours mean that someone has to repair something. Errors and delete buttons are ink.
- Data goes through `useResource` and `<QueryState>`, so a failed request never looks like an empty list.

## When the server sleeps

The free server needs about a minute to start. `app/server-monitor.ts` follows it (`checking`, `waking`, `ready`,
`offline`). Until it is ready, demo visitors see the records in `public/samples/demo.json`, with their dates moved to
today, and hooks return `isStored: true`. Staff never see sample records. Actions wait with `useEnsureReady()`.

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
