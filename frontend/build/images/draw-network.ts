/**
 * Draws src/assets/rail-network.svg, the small map on the landing page, from public/rail-network.geojson.
 * Run it after the network changes: `npx vite-node build/images/draw-network.ts`
 */
import { readFile, writeFile } from "node:fs/promises";
import { NETWORK_ASPECT, onNetwork } from "../../src/lib/network-frame";

type Point = [number, number];

const WIDTH = 900;
const HEIGHT = Math.round(WIDTH / NETWORK_ASPECT);
/** Detail smaller than this many units is dropped. */
const TOLERANCE = 1.5;

/** Ramer-Douglas-Peucker: keeps the points that change the shape of the line. */
function simplify(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const length = Math.hypot(bx - ax, by - ay);
  const distance = ([x, y]: Point) =>
    length ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length : Math.hypot(x - ax, y - ay);
  let far = 0;
  points.forEach((point, index) => {
    if (distance(point) > distance(points[far])) far = index;
  });
  if (far === 0 || distance(points[far]) < TOLERANCE) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, far + 1)), ...simplify(points.slice(far)).slice(1)];
}

const { features } = JSON.parse(await readFile("public/rail-network.geojson", "utf8"));
const paths = features.map((feature: { properties: { usage: string }; geometry: { coordinates: Point[][] } }) => {
  const d = feature.geometry.coordinates
    .map((line) => {
      const points = line.map(([lng, lat]): Point => {
        const { x, y } = onNetwork({ lat, lng });
        return [x * WIDTH, y * HEIGHT];
      });
      return `M${simplify(points)
        .map((point) => point.map((value) => Math.round(value)).join(" "))
        .join("L")}`;
    })
    .join("");
  const main = feature.properties.usage === "main";
  return `<path d="${d}" stroke-width="${main ? 2.4 : 1.4}"/>`;
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" fill="none" stroke="#000" stroke-linejoin="round">${paths.join("")}</svg>\n`;
await writeFile("src/assets/rail-network.svg", svg);
console.log(`rail-network.svg: ${svg.length} bytes, ${WIDTH} x ${HEIGHT}`);
