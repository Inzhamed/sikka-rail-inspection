import type { ReactNode } from "react";
import { usePageHeading } from "@/lib/use-page-heading";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Buttons at the end of the row. */
  actions?: ReactNode;
  className?: string;
}

/** The h1 of a page. Takes focus after a navigation. One per page. */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  const heading = usePageHeading();
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="min-w-0">
        <h1 {...heading} className="text-2xl font-semibold">
          {title}
        </h1>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
