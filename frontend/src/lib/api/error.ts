import { ui } from "@/content/ui";

export type ApiErrorKind = "http" | "network" | "timeout";

interface ApiErrorOptions {
  kind: ApiErrorKind;
  status?: number;
  detail?: string;
  retryAfter?: number;
}

/** Every failed call ends up as one of these, so screens never look at a raw response. */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  /** HTTP status, or null when no answer arrived. */
  readonly status: number | null;
  /** The server's own explanation, when it gave one. */
  readonly detail: string | null;
  /** Seconds to wait before trying again, as the server said it (429 and 503). */
  readonly retryAfter: number | null;
  private readonly receivedAt = Date.now();

  constructor({ kind, status, detail, retryAfter }: ApiErrorOptions) {
    super(detail ?? (status ? `HTTP ${status}` : kind));
    this.name = "ApiError";
    this.kind = kind;
    this.status = status ?? null;
    this.detail = detail ?? null;
    this.retryAfter = retryAfter ?? null;
  }

  /** Seconds left of that wait. 0 when there is nothing to wait for. */
  secondsLeft(now = Date.now()): number {
    return Math.max(0, Math.ceil((this.receivedAt - now) / 1000 + (this.retryAfter ?? 0)));
  }
}

/** FastAPI sends a string, or a list of field errors for 422. */
export function readDetail(body: unknown): string | undefined {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && typeof detail[0]?.msg === "string") {
    return detail[0].msg.replace(/^Value error, /, "");
  }
  return undefined;
}

/** Seconds from a Retry-After header, which may also be a date. */
export function readRetryAfter(header: string | null, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.ceil((date - now) / 1000));
}

const UNAVAILABLE = [502, 503, 504];

/** Worth repeating without the user: the request may simply succeed next time. */
export const isTransient = (error: unknown): boolean =>
  error instanceof ApiError &&
  (error.kind === "network" || (error.status !== null && UNAVAILABLE.includes(error.status)));

/** The record is no longer what the person saw when they changed it. */
export const isConflict = (error: unknown): boolean => error instanceof ApiError && error.status === 409;

export type FailedAction = keyof typeof ui.errors.failed;

const minutesLeft = (error: ApiError) => Math.max(1, Math.ceil((error.secondsLeft() || 60) / 60));
const secondsLeft = (error: ApiError) => error.secondsLeft() || 30;

/** The server uses 409 for a limit that is reached and for a record that changed. Only its text tells them apart. */
const isLimit = (error: ApiError) => /too many|at most/i.test(error.detail ?? "");

type Reasons = Partial<Record<number | Exclude<ApiErrorKind, "http">, (error: ApiError) => string>>;

const { errors } = ui;

/** What a status means for one action, where that is more helpful than the general text. */
const SPECIFIC: Partial<Record<FailedAction, Reasons>> = {
  inspect: {
    network: () => errors.photo.offline,
    timeout: () => errors.photo.timeout,
    415: () => errors.photo.notAPhoto,
    422: () => errors.photo.badSize,
    429: (error) => errors.photo.quota(minutesLeft(error)),
    503: (error) => errors.photo.queueFull(secondsLeft(error)),
  },
  saveDefect: {
    404: () => errors.photo.expired,
    409: () => errors.photo.nothingToSave,
  },
  saveJoint: { 404: () => errors.photo.expired, 409: () => errors.photo.nothingToSave },
  updateDefect: {
    403: () => errors.sampleReadOnly,
    409: (error) => (isLimit(error) ? errors.tooManyStatusChanges : errors.changedByColleague),
  },
  addNote: {
    403: () => errors.sampleReadOnly,
    409: (error) => (isLimit(error) ? errors.tooManyNotes : errors.statusChange),
  },
  fileReport: {
    403: () => errors.sampleReadOnly,
    409: (error) => (isLimit(error) ? errors.tooManyReports : errors.statusChange),
  },
  saveUser: { 400: () => errors.lastAdmin, 409: () => errors.emailTaken },
  deleteUser: { 400: () => errors.ownAccount },
  saveProfile: { 409: () => errors.emailTaken },
  changePassword: { 400: () => errors.wrongPassword },
};

/** Why it failed, for example "Too many attempts. Try again in 12 minutes." */
export function errorReason(error: unknown, action?: FailedAction): string {
  if (!(error instanceof ApiError)) return errors.unknown;
  const { kind, status } = error;
  const specific = action && SPECIFIC[action]?.[kind === "http" ? (status ?? 0) : kind];
  if (specific) return specific(error);
  if (kind === "timeout") return errors.timeout;
  if (kind === "network") return errors.offline;
  switch (status) {
    case 429:
      return errors.byStatus[429](minutesLeft(error));
    case 503:
      return errors.byStatus[503](secondsLeft(error));
    case 400:
    case 401:
    case 403:
    case 404:
    case 409:
    case 413:
    case 415:
    case 422:
      return errors.byStatus[status];
    default:
      return errors.unknown;
  }
}

/** What failed, then why: "The note was not added. No connection to the server." */
export const errorMessage = (error: unknown, action: FailedAction): string =>
  `${errors.failed[action]} ${errorReason(error, action)}`;
