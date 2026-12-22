import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Plugin } from "vite";
import { toScores, type Scores } from "../src/content/scores";
import type { Box } from "../src/lib/api/types";
import type { SampleSummary } from "../src/lib/strip-frames";

const MODULE = "virtual:landing-data";

const WEB = path.resolve(import.meta.dirname, "..");
const SUMMARY = path.join(WEB, "../ml/results/summary.json");
const COPY = path.join(WEB, "src/content/scores.gen.json");
const MANIFEST = path.join(WEB, "public/samples/manifest.json");

const readJson = async (file: string) => JSON.parse(await readFile(file, "utf8"));
const formatted = (scores: Scores) => `${JSON.stringify(scores, null, 2)}\n`;

/**
 * The scores come from ml/results/summary.json. The Docker image is built from the frontend folder alone, so a build
 * that can see the summary keeps a copy of the few numbers the page needs, and one that cannot uses that copy.
 */
export async function readScores(): Promise<Scores> {
  return existsSync(SUMMARY) ? toScores(await readJson(SUMMARY)) : readJson(COPY);
}

export async function copyIsCurrent(): Promise<boolean> {
  return existsSync(COPY) && (await readFile(COPY, "utf8")).replace(/\r/g, "") === formatted(await readScores());
}

const rounded = (box: Box) => box.map((value) => Math.round(value * 1000) / 1000) as Box;

/** What the pictures on the landing page need from a sample: a small part of the manifest. */
export function summarize({ id, photo, thumbnail, title, origin, location, result }: SampleSummary): SampleSummary {
  const { primary, detections, imageSize, railBox, rotated } = result;
  return {
    id,
    photo,
    thumbnail,
    title,
    origin,
    location,
    result: {
      imageSize,
      railBox: railBox && rounded(railBox),
      rotated,
      primary: primary && { displayName: primary.displayName, severity: primary.severity },
      detections: detections.map(({ kind, severity, box }) => ({ kind, severity, box: rounded(box) })),
    },
  };
}

/** Gives the landing page its scores and samples at build time, so its HTML is complete before any request. */
export function landingData(): Plugin {
  let isBuild = false;
  return {
    name: "sikka:landing-data",
    configResolved: ({ command }) => {
      isBuild = command === "build";
    },
    resolveId: (id) => (id === MODULE ? `\0${MODULE}` : undefined),
    async load(id) {
      if (id !== `\0${MODULE}`) return;
      this.addWatchFile(MANIFEST);
      if (existsSync(SUMMARY)) this.addWatchFile(SUMMARY);
      const scores = await readScores();
      if (isBuild && !(await copyIsCurrent())) await writeFile(COPY, formatted(scores));
      const samples = ((await readJson(MANIFEST)) as SampleSummary[]).map(summarize);
      return `export const scores = ${JSON.stringify(scores)};\nexport const samples = ${JSON.stringify(samples)};`;
    },
  };
}
