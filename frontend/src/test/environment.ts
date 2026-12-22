import { builtinEnvironments, type Environment } from "vitest/environments";

/** jsdom replaces these with its own versions, which Node's fetch does not accept. */
const { AbortController, AbortSignal, Blob, File, FormData } = globalThis;

export default {
  ...builtinEnvironments.jsdom,
  name: "jsdom-with-node-fetch",
  async setup(global, options) {
    const environment = await builtinEnvironments.jsdom.setup(global, options);
    Object.assign(global, { AbortController, AbortSignal, Blob, File, FormData });
    // Recent Node versions have their own localStorage, which is undefined without a command line flag.
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(global, name, { value: global.jsdom.window[name], configurable: true });
    }
    return environment;
  },
} satisfies Environment;
