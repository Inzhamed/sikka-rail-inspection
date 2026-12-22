import { ui } from "@/content/ui";

/** Appears after a moment, so a fast load does not flash it. */
export function FullPageSpinner() {
  return (
    <div
      role="status"
      className="flex min-h-dvh items-center justify-center text-muted-foreground animate-in fade-in-0 fill-mode-both delay-500"
    >
      {ui.common.loading}
    </div>
  );
}
