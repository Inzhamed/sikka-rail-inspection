import { request } from "@/lib/api/client";
import type {
  Analysis,
  DefectCreate,
  DefectDetail,
  DefectPage,
  DefectQuery,
  DefectUpdate,
  Meta,
  ProfileUpdate,
  RailCropMode,
  Ready,
  Report,
  ReportCreate,
  ReportUpdate,
  TokenResponse,
  User,
  UserCreate,
  UserUpdate,
} from "@/lib/api/types";

/** Longer than the server's own queue limit, so the server gets to say why it gave up. */
const ANALYSIS_TIMEOUT = 90_000;

/** One function per endpoint. Reads take an AbortSignal so a query can be cancelled. */
export const api = {
  ready: (signal?: AbortSignal, timeout?: number) => request<Ready>("/ready", { signal, timeout, auth: false }),
  meta: (signal?: AbortSignal) => request<Meta>("/meta", { signal, auth: false }),

  login: (email: string, password: string) =>
    request<TokenResponse>("/auth/login", { method: "POST", body: { email, password }, auth: false }),
  demo: () => request<TokenResponse>("/auth/demo", { method: "POST", auth: false }),
  me: (signal?: AbortSignal) => request<User>("/auth/me", { signal }),

  defects: (query: DefectQuery = {}, signal?: AbortSignal) =>
    request<DefectPage>("/defects", { query: { ...query }, signal }),
  defect: (id: string, signal?: AbortSignal) => request<DefectDetail>(`/defects/${id}`, { signal }),
  createDefect: (body: DefectCreate) => request<DefectDetail>("/defects", { method: "POST", body }),
  updateDefect: (id: string, body: DefectUpdate) => request<DefectDetail>(`/defects/${id}`, { method: "PATCH", body }),
  addNote: (id: string, text: string) =>
    request<DefectDetail>(`/defects/${id}/notes`, { method: "POST", body: { text } }),
  deleteDefect: (id: string) => request<void>(`/defects/${id}`, { method: "DELETE" }),

  analyze: (image: File, railCrop: RailCropMode, signal?: AbortSignal) => {
    const body = new FormData();
    body.append("image", image);
    body.append("railCrop", railCrop);
    return request<Analysis>("/analyses", { method: "POST", body, signal, timeout: ANALYSIS_TIMEOUT });
  },

  reports: (signal?: AbortSignal) => request<Report[]>("/reports", { signal }),
  createReport: (body: ReportCreate) => request<Report>("/reports", { method: "POST", body }),
  correctReport: (id: string, body: ReportUpdate) => request<Report>(`/reports/${id}`, { method: "PATCH", body }),

  users: (signal?: AbortSignal) => request<User[]>("/users", { signal }),
  createUser: (body: UserCreate) => request<User>("/users", { method: "POST", body }),
  updateUser: (id: string, body: UserUpdate) => request<User>(`/users/${id}`, { method: "PATCH", body }),
  deleteUser: (id: string) => request<void>(`/users/${id}`, { method: "DELETE" }),
  updateProfile: (body: ProfileUpdate) => request<User>("/users/me", { method: "PATCH", body }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<unknown>("/users/me/password", { method: "POST", body: { currentPassword, newPassword } }),
};
