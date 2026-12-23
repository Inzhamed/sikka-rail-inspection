/** Realistic records for tests and for the /dev/components page. Boxes are close to what the model returns. */
import type { Analysis, DefectDetail, DefectSummary, Detection, Meta, Report, User } from "@/lib/api/types";
import type { DemoSnapshot, Sample } from "@/lib/stored";

export const demoUser: User = { id: "demo-1", name: "Demo visitor", email: "", role: "demo", createdAt: null };
export const technician: User = {
  id: "user-1",
  name: "Test Technician",
  email: "tech@example.test",
  role: "technician",
  createdAt: "2026-01-05T09:00:00Z",
};
export const admin: User = {
  ...technician,
  id: "user-2",
  name: "Test Admin",
  email: "admin@example.test",
  role: "admin",
};

export const meta: Meta = {
  version: "2.0.0",
  demoEnabled: true,
  demoTtlHours: 24,
  demoAnalysesPerHour: 30,
  maxUploadMb: 10,
  confidenceThreshold: 0.25,
  classes: [
    { label: "Healthy", displayName: "Healthy rail", kind: "healthy", severity: null, description: "" },
    { label: "Joint", displayName: "Rail joint", kind: "joint", severity: "low", description: "" },
    { label: "SSquats", displayName: "Squat cluster", kind: "damage", severity: "medium", description: "" },
    { label: "Squats", displayName: "Squat", kind: "damage", severity: "high", description: "" },
  ],
};

const detection = (label: "Squats" | "SSquats" | "Joint" | "Healthy", box: Detection["box"], confidence: number) => {
  const { displayName, kind, severity } = meta.classes.find((item) => item.label === label)!;
  return { label, displayName, kind, severity, confidence, box } satisfies Detection;
};

const squat = detection("Squats", [0.28, 0.41, 0.47, 0.59], 0.74);
const cluster = detection("SSquats", [0.14, 0.13, 0.77, 0.66], 0.81);
const joint = detection("Joint", [0.02, 0.2, 0.88, 0.29], 0.9);

export const detections = { squat, cluster, joint };

function sample(
  id: string,
  title: string,
  verdict: Analysis["verdict"],
  found: Detection[],
  extra: Partial<Sample["result"]> = {},
): Sample {
  const primary = found.find(({ severity }) => severity) ?? null;
  return {
    id,
    photo: `${id}.jpg`,
    thumbnail: `${id}.jpg`,
    title,
    origin: id.startsWith("field") ? "field-photo" : "test-image",
    location: { lat: 36.19, lng: 5.41, trackId: "Line 1", kmMarker: 280.1 },
    place: "near Sétif",
    result: {
      verdict,
      primary,
      detections: found,
      railDetection: "skipped",
      railConfidence: null,
      railBox: null,
      rotated: false,
      photoProblems: [],
      imageSize: [640, 640],
      timingsMs: { queue: 0, rail: 0, defects: 35, total: 52 },
      ...extra,
    },
  };
}

export const samples: Sample[] = [
  sample("squats-1", "Squat", "damage", [squat]),
  sample("ssquats-2", "Squat cluster", "damage", [cluster]),
  sample("joint-1", "Rail joint", "joint", [joint]),
  sample("healthy-1", "Healthy rail", "healthy", [detection("Healthy", [0, 0, 1, 1], 0.95)]),
  sample("squats-2", "Squat", "damage", [detection("Squats", [0.32, 0.43, 0.56, 0.58], 0.83)]),
  sample("joint-2", "Rail joint", "joint", [detection("Joint", [0.03, 0.15, 0.98, 0.29], 0.88)]),
  sample("field-1", "Field photo", "joint", [detection("Joint", [0.54, 0.25, 0.61, 0.56], 0.71)], {
    railDetection: "cropped",
    railConfidence: 0.93,
    railBox: [0, 0.24, 1, 0.56],
    rotated: true,
  }),
  sample("ssquats-1", "Squat cluster", "damage", [detection("SSquats", [0.24, 0.02, 0.9, 0.98], 0.66)]),
];

export const analysis: Analysis = {
  ...samples[0].result,
  id: "analysis-1",
  photoId: "photo-1",
  thumbnailId: "thumb-1",
  expiresAt: "2026-12-22T11:00:00Z",
};

export function defectDetail(overrides: Partial<DefectDetail> = {}): DefectDetail {
  return {
    id: "defect-a",
    type: "Squats",
    displayName: "Squat",
    kind: "damage",
    severity: "high",
    status: "pending",
    foundBy: "model",
    confidence: 0.74,
    location: { lat: 36.19, lng: 5.41, trackId: "Line 1", kmMarker: 280.1 },
    thumbnailId: "static:squats-1.jpg",
    detectedAt: "2026-12-20T08:00:00Z",
    photoTakenAt: null,
    resolvedAt: null,
    assignedTo: null,
    createdBy: "Demo visitor",
    source: "web",
    isDemo: true,
    canEdit: true,
    photoId: "static:squats-1.jpg",
    imageSize: [640, 640],
    railBox: null,
    railDetection: "skipped",
    rotated: false,
    photoProblems: [],
    detections: [squat],
    detectionIndex: 0,
    samePhoto: [],
    description: "",
    scheduledFor: null,
    notes: [],
    history: [
      {
        event: "status",
        status: "pending",
        previousLocation: null,
        previousValue: null,
        newValue: null,
        changedBy: "Demo visitor",
        changedAt: "2026-12-20T08:00:00Z",
      },
    ],
    expiresAt: null,
    ...overrides,
  };
}

export const defectA = defectDetail();
export const defectB = defectDetail({
  id: "defect-b",
  type: "Joint",
  displayName: "Rail joint",
  kind: "joint",
  severity: "low",
  confidence: 0.9,
  detectedAt: "2026-12-19T08:00:00Z",
  photoId: "static:joint-1.jpg",
  thumbnailId: "static:joint-1.jpg",
  detections: [joint],
  location: { lat: 36.37, lng: 3.9, trackId: "Line 2", kmMarker: null },
});

export const report: Report = {
  id: "report-1",
  defectId: "defect-a",
  title: "Squat repair, Line 1",
  description: "",
  action: "Ground the running surface",
  materials: "",
  technician: "Track team 2",
  timeRequired: "3 hours",
  createdBy: "Test Technician",
  createdAt: "2026-12-20T10:00:00Z",
  corrections: [],
  canEdit: true,
};

/** The records stored with the site. Ids differ from the live ones, so a test can tell which are on screen. */
export const demoSnapshot: DemoSnapshot = {
  anchor: "2026-12-22T00:00:00Z",
  defects: [
    defectDetail({ id: "seed-1", displayName: "Squat cluster", type: "SSquats", source: "seed", canEdit: false }),
  ],
  reports: [{ ...report, id: "seed-report", defectId: "seed-1", title: "Stored repair report", canEdit: false }],
};

export const page = (...items: DefectSummary[]) => ({ items, total: items.length });
