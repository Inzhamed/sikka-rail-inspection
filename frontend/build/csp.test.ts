import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { contentSecurityPolicy } from "./csp";

const html = readFileSync("index.html", "utf8");
const policy = contentSecurityPolicy(html, "https://api.example.test/api");

it("allows the theme script by its hash and no other inline script", () => {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
  expect(policy).toContain(`script-src 'self' 'sha256-${createHash("sha256").update(script).digest("base64")}';`);
});

it("allows the API and the map tiles, by origin", () => {
  expect(policy).toContain("connect-src 'self' https://api.example.test;");
  expect(policy).toMatch(/img-src [^;]*https:\/\/tile\.openstreetmap\.org https:\/\/api\.example\.test;/);
});
