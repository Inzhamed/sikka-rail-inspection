import { InlineNotice } from "@/components/inline-notice";
import { ui } from "@/content/ui";
import { ApiError, errorMessage, type FailedAction } from "@/lib/api/error";
import { useSecondsLeft } from "@/lib/use-seconds";

interface ErrorNoticeProps {
  error: unknown;
  /** What was being done, to start the sentence: "The note was not added." */
  action: FailedAction;
  onRetry?: () => void;
  /** Replaces the text, for a screen with something more specific to say. */
  children?: string;
  className?: string;
}

/** A failed request in words, with Retry. After a 429 or 503, Retry waits as long as the server asked. */
export function ErrorNotice({ error, action, onRetry, children, className }: ErrorNoticeProps) {
  const secondsLeft = useSecondsLeft(error);
  const waited = error instanceof ApiError && error.retryAfter !== null && secondsLeft === 0;
  return (
    <InlineNotice
      tone="problem"
      className={className}
      action={onRetry && { label: ui.common.retry, onClick: onRetry, disabled: secondsLeft > 0 }}
    >
      {children ?? (waited ? ui.errors.failed[action] : errorMessage(error, action))}
    </InlineNotice>
  );
}
