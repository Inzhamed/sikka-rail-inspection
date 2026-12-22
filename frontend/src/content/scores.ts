/**
 * The numbers the landing page may show, and where each one comes from.
 *
 * `text` and `interval` are the strings ml/summarize.py wrote. They are quoted, never rounded again here, so the page,
 * the model card and the summary always show the same digits. The raw numbers only place marks on a scale.
 */

/** A score from 0 to 1 with its 95% interval: how much it could move with other photos of the same kind. */
export interface Measured {
  text: string;
  /** For example "0.976 to 0.994". */
  interval: string;
  value: number;
  low: number;
  high: number;
}

/** Times are milliseconds per photo for the defect model alone. */
export interface Scores {
  /** The deployed model on the test photos, without copies of training photos. */
  test: {
    photos: number;
    copiesRemoved: number;
    map50: Measured;
    /** The weak number, shown on purpose. */
    squatMap50_95: Measured;
  };
  /** The same small model retrained with whole blocks of footage held out. Null until it is measured. */
  strict: {
    photos: number;
    map50: Measured;
    /** The deployed model on the same photos. It trained on footage from those blocks, so this is not a fair score. */
    deployedMap50: string | null;
  } | null;
  /** The deployed model with the settings the API uses: one thread. */
  apiMs: number;
  /** The 2025 and 2026 models on the same photos. Times: same laptop, same day, all cores. */
  comparison: { photos: number; old: ModelScore; new: ModelScore };
  /** The 2025 model before and after the gray border, on all test photos. */
  border: { before: string; after: string; points: number };
}

export interface ModelScore {
  name: string;
  millionParams: number;
  map50: string;
  cpuMs: number;
}

type Interval = readonly number[];

interface SplitScore {
  images: number;
  mAP50: number;
  mAP50_interval: Interval;
  display: { mAP50: string; mAP50_interval: string };
}

/** The parts of ml/results/summary.json used here. */
export interface Summary {
  test_dedup: SplitScore & { per_class: { Squats: { mAP50_95: number; mAP50_95_interval: Interval } } };
  strict: SplitScore | null;
  strict_deployed_model_contaminated?: SplitScore | null;
  yolov8m_test_all: SplitScore;
  yolov8m_test_all_without_border: SplitScore;
  yolov8m_test_dedup: SplitScore;
  copies: { test_photos_also_in_training: number };
  latency: {
    api_settings_one_thread: { median: number };
    october_2026_all_cores: { yolov8n_fp32: { mean_ms: number }; yolov8m_fp32: { mean_ms: number } };
  };
}

/** Facts about the two architectures, not measurements (ml/README.md). */
const MILLION_PARAMS = { yolov8n: 3.0, yolov8m: 25.9 };

const overall = ({ mAP50, mAP50_interval: [low, high], display }: SplitScore): Measured => ({
  text: display.mAP50,
  interval: display.mAP50_interval,
  value: mAP50,
  low,
  high,
});

/** The summary has no display strings for single classes, so these follow the format of ml/summarize.py. */
const single = (value: number, [low, high]: Interval): Measured => ({
  text: value.toFixed(3),
  interval: `${low.toFixed(3)} to ${high.toFixed(3)}`,
  value,
  low,
  high,
});

export function toScores(summary: Summary): Scores {
  const { test_dedup: test, strict, yolov8m_test_dedup: old, latency } = summary;
  const { yolov8m_test_all_without_border: before, yolov8m_test_all: after } = summary;
  const squats = test.per_class.Squats;
  const times = latency.october_2026_all_cores;
  return {
    test: {
      photos: test.images,
      copiesRemoved: summary.copies.test_photos_also_in_training,
      map50: overall(test),
      squatMap50_95: single(squats.mAP50_95, squats.mAP50_95_interval),
    },
    strict: strict && {
      photos: strict.images,
      map50: overall(strict),
      deployedMap50: summary.strict_deployed_model_contaminated?.display.mAP50 ?? null,
    },
    apiMs: latency.api_settings_one_thread.median,
    comparison: {
      photos: old.images,
      old: {
        name: "YOLOv8m",
        millionParams: MILLION_PARAMS.yolov8m,
        map50: old.display.mAP50,
        cpuMs: times.yolov8m_fp32.mean_ms,
      },
      new: {
        name: "YOLOv8n",
        millionParams: MILLION_PARAMS.yolov8n,
        map50: test.display.mAP50,
        cpuMs: times.yolov8n_fp32.mean_ms,
      },
    },
    border: {
      before: before.display.mAP50,
      after: after.display.mAP50,
      points: Math.round((after.mAP50 - before.mAP50) * 100),
    },
  };
}
