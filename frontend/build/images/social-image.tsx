/**
 * Draws public/og-image.jpg, the picture people see when someone shares a link: the name plate, the headline and a
 * length of rail with what the model found on it. Run it again after a change to any of the three:
 *
 *   CHROME="path/to/chrome" npx vite-node build/images/social-image.tsx
 *
 * Any recent Chrome or Chromium works. It is used once for the drawing and once to save it as a JPEG.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { Nameplate } from "@/components/nameplate";
import { landing } from "@/content/landing";
import { turnClockwise } from "@/lib/boxes";
import { framesFromSamples, type SampleSummary } from "@/lib/strip-frames";

const WIDTH = 1200;
const HEIGHT = 630;
const FRAME = 300;
/** Only photos under public/samples may be published. These four show each kind of finding. */
const FRAMES = ["ssquats-2", "joint-2", "field-1", "squats-1"];
/** The light values of styles/tokens.css. */
const COLORS = { high: "#CF4711", medium: "#EE9A2B", low: "#12408F", critical: "#A8121C", healthy: "#4C5B66" };
const MAX_BYTES = 150_000;

const chrome = process.env.CHROME;
if (!chrome) throw new Error("Set CHROME to the path of a Chrome or Chromium program");

const file = (relative: string) => pathToFileURL(path.resolve(relative)).href;
const samples: SampleSummary[] = JSON.parse(readFileSync("public/samples/manifest.json", "utf8"));
const frames = framesFromSamples(samples, String);

const strip = FRAMES.map((id) => {
  const frame = frames.find((item) => item.id === id)!;
  const boxes = frame.detections.map(({ box, severity }) => {
    const [x1, y1, x2, y2] = (frame.turned ? turnClockwise(box) : box).map((value) => value * FRAME);
    const shape = `x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" fill="none"`;
    return `<rect ${shape} stroke="#fff" stroke-width="10"/><rect ${shape} stroke="${COLORS[severity ?? "healthy"]}" stroke-width="5"/>`;
  });
  return `<div class="frame"><img src="${file(`public/samples/${id}.jpg`)}" style="${frame.turned ? "transform:rotate(90deg)" : ""}">
    <svg viewBox="0 0 ${FRAME} ${FRAME}">${boxes.join("")}</svg></div>`;
});

const drawing = `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: DINish; src: url("${file("src/assets/fonts/dinish.woff2")}"); font-weight: 400 600 }
  * { margin: 0 }
  body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #EDF0F1; color: #14212B }
  .top { display: flex; align-items: center; gap: 48px; height: ${HEIGHT - FRAME}px; padding: 0 56px }
  .top svg { height: 172px; flex: none } .fill-primary { fill: #12408F }
  h1 { font: 600 60px/1.12 DINish } h1 span { display: block }
  .strip { display: flex } .frame { position: relative; width: ${FRAME}px; height: ${FRAME}px }
  .frame > * { position: absolute; width: 100%; height: 100% }
</style><div class="top">${renderToStaticMarkup(<Nameplate />)}
<h1>${landing.hero.headline.map((sentence) => `<span>${sentence}</span>`).join("")}</h1></div>
<div class="strip">${strip.join("")}</div>`;

const folder = mkdtempSync(path.join(tmpdir(), "sikka-social-"));
const run = (page: string, ...options: string[]) => {
  const source = path.join(folder, "page.html");
  writeFileSync(source, page);
  return execFileSync(
    chrome,
    ["--headless", "--hide-scrollbars", "--allow-file-access-from-files", ...options, pathToFileURL(source).href],
    { encoding: "utf8", maxBuffer: 1e8, stdio: ["ignore", "pipe", "ignore"] },
  );
};
try {
  const png = path.join(folder, "drawing.png");
  run(drawing, `--screenshot=${png}`, `--window-size=${WIDTH},${HEIGHT}`, "--virtual-time-budget=5000");
  const saved = run(
    `<img src="data:image/png;base64,${readFileSync(png, "base64")}"><p></p><script>
      onload = () => {
        const picture = document.querySelector("img");
        const canvas = Object.assign(document.createElement("canvas"), { width: ${WIDTH}, height: ${HEIGHT} });
        canvas.getContext("2d").drawImage(picture, 0, 0);
        document.querySelector("p").textContent = canvas.toDataURL("image/jpeg", 0.82);
        picture.remove();
      };
    </script>`,
    "--dump-dom",
    "--virtual-time-budget=5000",
  );
  const jpeg = Buffer.from(saved.match(/<p>data:image\/jpeg;base64,([^<]+)</)![1], "base64");
  if (jpeg.length > MAX_BYTES) throw new Error(`${jpeg.length} bytes is over the limit of ${MAX_BYTES}`);
  writeFileSync("public/og-image.jpg", jpeg);
  console.log(`og-image.jpg: ${jpeg.length} bytes`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
