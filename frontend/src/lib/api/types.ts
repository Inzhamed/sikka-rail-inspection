/** Short names for the generated API types. To change a shape, change backend/app/schemas.py and regenerate. */
import type { components } from "@/lib/api/schema.gen";

type Schemas = components["schemas"];

export type User = Schemas["UserOut"];
export type Role = User["role"];
export type StaffRole = Exclude<Role, "demo">;
export type TokenResponse = Schemas["TokenOut"];
export type UserCreate = Schemas["UserCreate"];
export type UserUpdate = Schemas["UserUpdate"];
export type ProfileUpdate = Schemas["ProfileUpdate"];

export type Detection = Schemas["DetectionOut"];
export type FindingKind = Detection["kind"];
/** x1, y1, x2, y2 as fractions (0 to 1) of the stored photo. */
export type Box = Detection["box"];
export type Analysis = Schemas["AnalysisOut"];
/** What the models found in one photo, without the ids of a saved analysis. */
export type InspectionResult = Omit<Analysis, "id" | "photoId" | "thumbnailId" | "expiresAt">;
export type Verdict = Analysis["verdict"];
export type RailCropMode = "auto" | "always" | "never";

export type DefectSummary = Schemas["DefectSummary"];
export type DefectDetail = Schemas["DefectDetail"];
export type DefectPage = Schemas["DefectPage"];
/** A change to a defect always says what it replaces, so it can not undo what a colleague just did. */
export type DefectUpdate = Schemas["DefectUpdate"] & { seen: NonNullable<Schemas["DefectUpdate"]["seen"]> };
export type DefectCreate = Schemas["DefectCreate"];
export type DefectLocation = Schemas["Location"];
export type ReportUpdate = Schemas["ReportUpdate"];
export type PhotoProblem = InspectionResult["photoProblems"][number];
export type MissedType = NonNullable<DefectCreate["missed"]>[number];
export type HistoryEntry = DefectDetail["history"][number];
export type Severity = DefectSummary["severity"];
export type RepairStatus = DefectSummary["status"];

export type Report = Schemas["ReportOut"];
export type ReportCreate = Schemas["ReportCreate"];

export type Meta = Schemas["MetaOut"];
export type Ready = Schemas["ReadyOut"];

/** Filters of GET /defects. The server applies them before it cuts the page. */
export interface DefectQuery {
  status?: RepairStatus;
  severity?: Severity;
  type?: string;
  limit?: number;
  offset?: number;
}
