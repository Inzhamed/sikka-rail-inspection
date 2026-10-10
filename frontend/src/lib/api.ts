import axios from "axios";
import type {
  Analysis,
  Defect,
  DefectLocation,
  DefectUpdate,
  Meta,
  RailCropMode,
  Report,
  ReportInput,
  Role,
  TokenResponse,
  User,
} from "@/lib/types";

export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8000/api").replace(/\/$/, "");

export const api = axios.create({ baseURL: API_URL, timeout: 90_000 });

const TOKEN_KEY = "rvg.token";

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const imageUrl = (imageId: string) => `${API_URL}/images/${imageId}`;

export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg).replace(/^Value error, /, "");
    if (error.code === "ECONNABORTED") return "The server took too long to respond. Please try again.";
    if (!error.response)
      return "Cannot reach the server. If it was asleep it is waking up, try again in a few seconds.";
  }
  return fallback;
}

const data = <T>(promise: Promise<{ data: T }>) => promise.then((response) => response.data);

export const endpoints = {
  health: () => data(api.get<{ status: string; modelsLoaded: boolean }>("/health", { timeout: 60_000 })),
  meta: () => data(api.get<Meta>("/meta")),

  login: (email: string, password: string) => data(api.post<TokenResponse>("/auth/login", { email, password })),
  demo: () => data(api.post<TokenResponse>("/auth/demo")),
  me: () => data(api.get<User>("/auth/me")),

  defects: () => data(api.get<Defect[]>("/defects")),
  updateDefect: (id: string, body: DefectUpdate) => data(api.patch<Defect>(`/defects/${id}`, body)),
  addNote: (id: string, text: string) => data(api.post<Defect>(`/defects/${id}/notes`, { text })),
  deleteDefect: (id: string) => api.delete(`/defects/${id}`),

  analyze: (file: File, railCrop: RailCropMode) => {
    const form = new FormData();
    form.append("image", file);
    form.append("railCrop", railCrop);
    return data(api.post<Analysis>("/analyses", form));
  },
  saveDefect: (body: { analysisId: string; location: DefectLocation; description: string }) =>
    data(api.post<Defect>("/defects", body)),

  reports: () => data(api.get<Report[]>("/reports")),
  createReport: (body: ReportInput) => data(api.post<Report>("/reports", body)),

  users: () => data(api.get<User[]>("/users")),
  createUser: (body: { name: string; email: string; password: string; role: Exclude<Role, "demo"> }) =>
    data(api.post<User>("/users", body)),
  updateUser: (id: string, body: { name?: string; email?: string; role?: Exclude<Role, "demo">; password?: string }) =>
    data(api.patch<User>(`/users/${id}`, body)),
  deleteUser: (id: string) => api.delete(`/users/${id}`),
  updateProfile: (body: { name?: string; email?: string }) => data(api.patch<User>("/users/me", body)),
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post("/users/me/password", { currentPassword, newPassword }),
};
