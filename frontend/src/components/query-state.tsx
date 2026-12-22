import { useContext, type ReactNode } from "react";
import { TitleSlot } from "@/app/layout/shell-context";
import type { Resource } from "@/app/resource";
import { ErrorNotice } from "@/components/error-notice";
import { InlineNotice } from "@/components/inline-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/content/ui";
import type { FailedAction } from "@/lib/api/error";
import { cn } from "@/lib/utils";

interface QueryStateProps<T> {
  resource: Resource<T>;
  /** What did not load, for the error text. */
  action: FailedAction;
  /** Shown while loading. Defaults to a few grey rows. */
  skeleton?: ReactNode;
  isEmpty?: (data: T) => boolean;
  /** What to show when there is nothing, usually an <EmptyState>. */
  empty?: ReactNode;
  /** Around everything but the data, for lists that reach the edges when the messages should not. */
  className?: string;
  children: (data: T) => ReactNode;
}

/**
 * Loading, server starting, failed (with Retry), empty, or the data. One place decides, so a failed request can never
 * look like an empty list.
 */
export function QueryState<T>({ resource, action, skeleton, isEmpty, empty, className, children }: QueryStateProps<T>) {
  const { state, data, error, retry } = resource;
  // The app's frame already says that the server is starting, once for the whole page.
  const inFrame = useContext(TitleSlot) !== null;
  if (state === "error") {
    return (
      <div className={className}>
        <ErrorNotice error={error} action={action} onRetry={retry} />
      </div>
    );
  }
  if (state === "ready") {
    return isEmpty?.(data as T) ? <div className={className}>{empty}</div> : <>{children(data as T)}</>;
  }
  return (
    <div className={cn("space-y-3", className)}>
      {state === "waking" && !inFrame && <InlineNotice>{ui.server.starting}</InlineNotice>}
      <div role="status">
        <span className="sr-only">{ui.common.loading}</span>
        {skeleton ?? <SkeletonRows />}
      </div>
    </div>
  );
}

function SkeletonRows() {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} className="h-14 w-full" />
      ))}
    </div>
  );
}

/** Nothing to show, and what to do about it. */
export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 py-6 text-muted-foreground">
      <p>{children}</p>
      {action}
    </div>
  );
}
