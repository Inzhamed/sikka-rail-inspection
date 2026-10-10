export type Severity = "low" | "medium" | "high" | "critical";
export type RepairStatus = "pending" | "scheduled" | "in-progress" | "resolved";
export type Role = "admin" | "technician" | "demo";
export type RailCropMode = "auto" | "always" | "never";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string | null;
}

export interface TokenResponse {
  accessToken: string;
  tokenType: string;
  user: User;
}

export interface Detection {
  label: string;
  displayName: string;
  confidence: number;
  severity: Severity | null;
  box: [number, number, number, number];
}

export interface DefectLocation {
  lat: number;
  lng: number;
  trackId: string;
  kmMarker: number | null;
}

export interface Note {
  text: string;
  author: string;
  createdAt: string;
}

export interface HistoryEntry {
  status: RepairStatus;
  changedBy: string;
  changedAt: string;
}

export interface Defect {
  id: string;
  type: string;
  displayName: string;
  severity: Severity;
  status: RepairStatus;
  confidence: number;
  location: DefectLocation;
  detections: Detection[];
  imageId: string;
  originalImageId: string;
  roiImageId: string;
  description: string;
  assignedTo: string | null;
  scheduledFor: string | null;
  detectedAt: string;
  createdBy: string;
  createdById: string;
  source: "web" | "desktop" | "seed";
  isDemo: boolean;
  notes: Note[];
  history: HistoryEntry[];
  expiresAt: string | null;
}

export interface DefectUpdate {
  status?: RepairStatus;
  severity?: Severity;
  assignedTo?: string | null;
  scheduledFor?: string | null;
  description?: string;
}

export interface Analysis {
  id: string;
  verdict: "defect" | "healthy" | "nothing_found";
  primary: Detection | null;
  detections: Detection[];
  railDetection: "cropped" | "not_found" | "skipped";
  railConfidence: number | null;
  rotated: boolean;
  imageSize: [number, number];
  originalImageId: string;
  roiImageId: string;
  annotatedImageId: string;
  timingsMs: { rail: number; defects: number; total: number };
  expiresAt: string;
}

export interface Report {
  id: string;
  defectId: string;
  title: string;
  description: string;
  action: string;
  materials: string;
  technician: string;
  timeRequired: string;
  createdBy: string;
  createdAt: string;
}

export interface ReportInput {
  defectId: string;
  title: string;
  description: string;
  action: string;
  materials: string;
  technician: string;
  timeRequired: string;
  markResolved: boolean;
}

export interface ClassInfo {
  label: string;
  displayName: string;
  severity: Severity | null;
  color: string;
  description: string;
}

export interface Meta {
  version: string;
  demoEnabled: boolean;
  demoTtlHours: number;
  classes: ClassInfo[];
}
