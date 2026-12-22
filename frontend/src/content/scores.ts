/** The numbers the landing page may show, and where each one comes from. */

/** Detection scores run from 0 to 1. Times are milliseconds per photo for the defect model alone. */
export interface Scores {
  /** The deployed model on the test photos, without copies of training photos. */
  test: {
    photos: number;
    copiesRemoved: number;
    map50: number;
    map50_95: number;
    /** The weak number, shown on purpose. */
    squatMap50_95: number;
  };
  /** The same small model retrained with whole blocks of footage held out. Null until it is measured. */
  strict: { photos: number; map50: number; map50_95: number } | null;
  /** The deployed model with the settings the API uses: one thread. */
  apiMs: number;
  /** The 2025 and 2026 models on the same photos. Times: same laptop, same day, all cores. */
  comparison: { photos: number; old: ModelScore; new: ModelScore };
  /** The 2025 model before and after the gray border, on all test photos. */
  border: { before: number; after: number };
}

export interface ModelScore {
  name: string;
  millionParams: number;
  map50: number;
  cpuMs: number;
}

interface SplitScore {
  images: number;
  mAP50: number;
  mAP50_95: number;
}

/** The parts of ml/results/summary.json used here. */
export interface Summary {
  test_dedup: SplitScore & { per_class: { Squats: { mAP50_95: number } } };
  strict: SplitScore | null;
  yolov8m_test_all: SplitScore;
  yolov8m_test_dedup: SplitScore;
  copies: { test_photos_also_in_training: number };
  latency: {
    api_settings_one_thread: { median: number };
    october_2026_all_cores: { yolov8n_fp32: { mean_ms: number }; yolov8m_fp32: { mean_ms: number } };
  };
}

/** Facts about the two architectures, not measurements (ml/README.md). */
const MILLION_PARAMS = { yolov8n: 3.0, yolov8m: 25.9 };

/** `withoutBorder` is ml/results/yolov8m-onnx-runner-test-border0.json, which the summary does not include. */
export function toScores(summary: Summary, withoutBorder: { mAP50: number }): Scores {
  const { test_dedup: test, strict, yolov8m_test_dedup: old, latency } = summary;
  const times = latency.october_2026_all_cores;
  return {
    test: {
      photos: test.images,
      copiesRemoved: summary.copies.test_photos_also_in_training,
      map50: test.mAP50,
      map50_95: test.mAP50_95,
      squatMap50_95: test.per_class.Squats.mAP50_95,
    },
    strict: strict && { photos: strict.images, map50: strict.mAP50, map50_95: strict.mAP50_95 },
    apiMs: latency.api_settings_one_thread.median,
    comparison: {
      photos: old.images,
      old: {
        name: "YOLOv8m",
        millionParams: MILLION_PARAMS.yolov8m,
        map50: old.mAP50,
        cpuMs: times.yolov8m_fp32.mean_ms,
      },
      new: {
        name: "YOLOv8n",
        millionParams: MILLION_PARAMS.yolov8n,
        map50: test.mAP50,
        cpuMs: times.yolov8n_fp32.mean_ms,
      },
    },
    border: { before: withoutBorder.mAP50, after: summary.yolov8m_test_all.mAP50 },
  };
}
