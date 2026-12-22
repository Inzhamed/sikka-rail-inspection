/** What the setup (global-setup.ts) tells the tests, which run in other processes: environment variables. */
import path from "node:path";

/** Inside node_modules, so Git, ESLint, Prettier and Vitest all leave it alone. */
export const OUTPUT = path.resolve(import.meta.dirname, "../../node_modules/sikka-e2e");
/** The site is served from a folder, as on GitHub Pages. An address that forgets it fails here and not in public. */
export const BASE_PATH = "/sikka-rail-inspection/";

export interface Admin {
  email: string;
  password: string;
}

export interface Environment {
  /** Address of the site, with a slash at the end. */
  siteUrl: string;
  /** Address of the API, ending in /api. */
  apiUrl: string;
  admin: Admin;
}

const VARIABLE = "SIKKA_E2E";

export const publish = (environment: Environment) => void (process.env[VARIABLE] = JSON.stringify(environment));

export function environment(): Environment {
  const value = process.env[VARIABLE];
  if (!value) throw new Error("The setup has not run: start the tests with `npm run e2e`");
  return JSON.parse(value);
}
