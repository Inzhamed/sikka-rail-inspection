import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { copyIsCurrent, readScores, summarize } from "./landing-data";

const SUMMARY = "../ml/results/summary.json";

it.runIf(existsSync(SUMMARY))("quotes the summary's own strings", async () => {
  const summary = JSON.parse(readFileSync(SUMMARY, "utf8"));
  const scores = await readScores();
  expect(scores.test.map50.text).toBe(summary.test_dedup.display.mAP50);
  expect(scores.strict?.map50.interval).toBe(summary.strict?.display.mAP50_interval);
  expect(scores.comparison.old.map50).toBe(summary.yolov8m_test_dedup.display.mAP50);
});

it("has an up-to-date copy of the scores for the Docker image: run `npm run build` when this fails", async () => {
  expect(await copyIsCurrent()).toBe(true);
});

it("keeps only what the pictures need from a sample", () => {
  const [sample] = JSON.parse(readFileSync("public/samples/manifest.json", "utf8"));
  const short = summarize(sample);
  expect(short.result).not.toHaveProperty("timingsMs");
  expect(short.result.detections[0].box).toHaveLength(4);
});
