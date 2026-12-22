import { CircleAlert, Info, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { cn } from "@/lib/utils";

interface InlineNoticeProps {
  /** "problem" is announced at once and drawn with a heavier line. Both are ink: warm colours mean damage. */
  tone?: "info" | "problem";
  children: ReactNode;
  action?: { label: string; onClick: () => void; disabled?: boolean };
  onDismiss?: () => void;
  className?: string;
}

/** A message in the page, next to what it is about. */
export function InlineNotice({ tone = "info", children, action, onDismiss, className }: InlineNoticeProps) {
  const Icon = tone === "problem" ? CircleAlert : Info;
  return (
    <div
      role={tone === "problem" ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 border-l-2 bg-card py-2.5 pl-3 pr-2.5",
        tone === "problem" ? "border-foreground" : "border-input",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
        <Icon className="mt-px size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {action && (
        // The type matters inside a form: without it, Retry would also submit the form.
        <Button type="button" variant="outline" size="sm" onClick={action.onClick} disabled={action.disabled}>
          {action.label}
        </Button>
      )}
      {onDismiss && (
        <Button type="button" variant="ghost" size="icon" onClick={onDismiss} aria-label={ui.common.close}>
          <X aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
