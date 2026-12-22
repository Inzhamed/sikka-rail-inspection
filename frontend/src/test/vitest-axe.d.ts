import "vitest";
import type { AxeMatchers } from "vitest-axe/matchers";

// vitest-axe declares its matchers for Vitest 0.x only.
declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Assertion extends AxeMatchers {}
}
