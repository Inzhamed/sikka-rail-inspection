import { ApiError, readDetail, readRetryAfter } from "@/lib/api/error";

// "||", not "??": CI passes an empty string when the variable is not set.
export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000/api").replace(/\/$/, "");

const DEFAULT_TIMEOUT = 20_000;

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  /** A plain object is sent as JSON, FormData as multipart. */
  body?: object | FormData;
  query?: Record<string, string | number | undefined>;
  signal?: AbortSignal;
  timeout?: number;
  /** False for calls that work without a session, such as signing in. */
  auth?: boolean;
}

/** How the client learns about the session without knowing where it is kept. */
export interface ClientHooks {
  getToken: () => string | null;
  /**
   * The server refused this token. Resolves to a new token to repeat the call once (demo sessions),
   * or to null when the session is over.
   */
  onUnauthorized: (refusedToken: string) => Promise<string | null>;
  /** No usable answer arrived, so the server may have gone to sleep. */
  onUnreachable: () => void;
}

let hooks: ClientHooks = {
  getToken: () => null,
  onUnauthorized: () => Promise.resolve(null),
  onUnreachable: () => undefined,
};

export function configureClient(next: ClientHooks): void {
  hooks = next;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = options.auth === false ? null : hooks.getToken();
  try {
    return await send<T>(path, options, token);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.status === 401 && token) {
      const renewed = await hooks.onUnauthorized(token);
      if (renewed) return send<T>(path, options, renewed);
    }
    if (error.kind !== "http" || error.status === 502 || error.status === 504) hooks.onUnreachable();
    throw error;
  }
}

async function send<T>(path: string, options: RequestOptions, token: string | null): Promise<T> {
  const { method = "GET", body, query, signal, timeout = DEFAULT_TIMEOUT } = options;
  signal?.throwIfAborted();

  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", abort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);

  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const isForm = body instanceof FormData;
  if (body && !isForm) headers["Content-Type"] = "application/json";

  try {
    const response = await fetch(`${API_URL}${path}${queryString(query)}`, {
      method,
      headers,
      body: isForm ? body : body && JSON.stringify(body),
      signal: controller.signal,
    });
    // The body is read inside this block, so the timeout covers a stalled download too.
    const text = await response.text();
    if (!response.ok) {
      throw new ApiError({
        kind: "http",
        status: response.status,
        detail: readDetail(parseJson(text)),
        retryAfter: readRetryAfter(response.headers.get("Retry-After")),
      });
    }
    return (text ? JSON.parse(text) : undefined) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // The caller cancelled: pass the AbortError on, TanStack Query ignores it.
    if (signal?.aborted) throw signal.reason;
    throw new ApiError({ kind: timedOut ? "timeout" : "network" });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

function queryString(query: RequestOptions["query"]): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) params.set(key, String(value));
  }
  const text = params.toString();
  return text && `?${text}`;
}

/** A proxy in front of the API can answer with an HTML error page. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
