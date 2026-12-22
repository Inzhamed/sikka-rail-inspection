import type { ReactNode } from "react";
import type { Resource } from "@/app/resource";
import { ErrorNotice } from "@/components/error-notice";
import { InlineNotice } from "@/components/inline-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/content/ui";
import type { FailedAction } from "@/lib/api/error";

interface QueryStateProps<T> {
  resource: Resource<T>;
  /** What did not load, for the error text. */
  action: FailedAction;
  /** Shown while loading. Defaults to a few grey rows. */
  skeleton?: ReactNode;
  isEmpty?: (data: T) => boolean;
  /** What to show when there is nothing, usually an <EmptyState>. */
  empty?: ReactNode;
  children: (data: T) => ReactNode;
}

/**
 * Loading, server starting, failed (with Retry), empty, or the data. One place decides, so a failed request can never
 * look like an empty list.
 */
export function QueryState<T>({ resource, action, skeleton, isEmpty, empty, children }: QueryStateProps<T>) {
  const { state, data, error, retry } = resource;
  if (state === "error") return <ErrorNotice error={error} action={action} onRetry={retry} />;
  if (state === "ready") return <>{isEmpty?.(data as T) ? empty : children(data as T)}</>;
  return (
    <div className="space-y-3">
      {state === "waking" && <InlineNotice>{ui.server.starting}</InlineNotice>}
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
