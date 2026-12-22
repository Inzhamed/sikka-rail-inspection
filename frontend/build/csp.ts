import { createHash } from "node:crypto";

const INLINE_SCRIPT = /<script>([\s\S]*?)<\/script>/g;

/**
 * What a page may load, as a <meta> tag, because GitHub Pages cannot send headers. Inline scripts are allowed one by
 * one, by the hash of their text. Styles may be inline: React, Leaflet and the toasts set them.
 */
export function contentSecurityPolicy(html: string, apiUrl: string): string {
  const api = new URL(apiUrl).origin;
  const hashes = [...html.matchAll(INLINE_SCRIPT)].map(
    ([, script]) => `'sha256-${createHash("sha256").update(script).digest("base64")}'`,
  );
  const policy = {
    "default-src": ["'self'"],
    "script-src": ["'self'", ...hashes],
    "style-src": ["'self'", "'unsafe-inline'"],
    // blob: is the visitor's own photo before it is sent.
    "img-src": ["'self'", "blob:", "data:", "https://tile.openstreetmap.org", api],
    "connect-src": ["'self'", api],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
  };
  const content = Object.entries(policy)
    .map(([directive, sources]) => [directive, ...sources].join(" "))
    .join("; ");
  return `<meta http-equiv="Content-Security-Policy" content="${content}" />`;
}
