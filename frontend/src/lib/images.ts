import { API_URL } from "@/lib/api/client";

/** A file under public/samples/. */
export const sampleUrl = (path: string): string => `${import.meta.env.BASE_URL}samples/${path}`;

const STATIC_PREFIX = "static:";

/** Stored sample records use ids like "static:squats-1.jpg", so the same screens work without the server. */
export const imageUrl = (id: string): string =>
  id.startsWith(STATIC_PREFIX) ? sampleUrl(id.slice(STATIC_PREFIX.length)) : `${API_URL}/images/${id}`;
