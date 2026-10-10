/**
 * Facts shown on the public landing page. Metrics come from ml/results/
 * (deployed YOLOv8n, backend runner, held-out test split); keep them in sync.
 */

export const REPO_URL = import.meta.env.VITE_REPO_URL ?? "https://github.com/Inzhamed/rail-view-guardian";

export const METRICS = {
  testImages: 184,
  datasetImages: 4412,
  mAP50: 0.989,
  mAP50_95: 0.739,
  precision: 0.987,
  recall: 0.971,
  defectsOnlyMAP50: 0.987,
  cpuMs: 35,
  modelMb: 12,
  modelParamsM: 3,
};

/** The 2025 YOLOv8m vs the deployed YOLOv8n, both through the API's own runner on the test split. */
export const MODEL_COMPARISON = {
  previous: { name: "YOLOv8m", params: "26M", mAP50: 0.97, cpuMs: 100 },
  deployed: { name: "YOLOv8n", params: "3M", mAP50: 0.989, cpuMs: 35 },
};

export const PER_CLASS = [
  { label: "Joint", mAP50: 0.995, recall: 1.0, precision: 0.986 },
  { label: "SSquats", mAP50: 0.995, recall: 0.96, precision: 1.0 },
  { label: "Squats", mAP50: 0.971, recall: 0.925, precision: 0.97 },
  { label: "Healthy", mAP50: 0.995, recall: 1.0, precision: 0.991 },
];

export const AUTHOR = {
  name: "Hamed Abdelaziz Inezarene",
  github: "https://github.com/Inzhamed",
};

export const STACK = [
  "Python",
  "Ultralytics YOLOv8",
  "PyTorch",
  "ONNX Runtime",
  "FastAPI",
  "MongoDB",
  "React + TypeScript",
  "Tailwind CSS",
  "Leaflet",
  "PySide6",
  "Docker",
  "GitHub Actions",
];
