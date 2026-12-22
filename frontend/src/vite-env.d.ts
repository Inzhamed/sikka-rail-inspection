/// <reference types="vite/client" />

/** Title of every route by path, and of "/404". Made by build/route-pages.ts from src/app/route-meta.ts. */
declare module "virtual:page-titles" {
  const titles: Record<string, string>;
  export default titles;
}

interface ImportMetaEnv {
  /** The API, for example https://example.com/api. Defaults to http://localhost:8000/api. */
  readonly VITE_API_URL?: string;
  readonly VITE_REPO_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Made by build/landing-data.ts from ml/results/summary.json and public/samples/manifest.json. */
declare module "virtual:landing-data" {
  export const scores: import("@/content/scores").Scores;
  export const samples: import("@/lib/strip-frames").SampleSummary[];
}
