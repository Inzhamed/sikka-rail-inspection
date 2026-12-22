import { ui } from "@/content/ui";
import { strings } from "@/features/inspect/strings";
import { ApiError, type FailedAction } from "@/lib/api/error";

/**
 * The text for a photo that arrived too slowly (408), for ErrorNotice. Only Inspect sends photos, so the general texts
 * don't know this status. Undefined for every other failure.
 */
export const slowUpload = (error: unknown, action: FailedAction): string | undefined =>
  error instanceof ApiError && error.status === 408
    ? `${ui.errors.failed[action]} ${strings.uploadTooSlow}`
    : undefined;
