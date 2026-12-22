import { useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { TitleSlot } from "@/app/layout/shell-context";
import { usePageHeading } from "@/lib/use-page-heading";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Buttons at the end of the row. */
  actions?: ReactNode;
  className?: string;
}

/**
 * The h1 of a page. Takes focus after a navigation. One per page. Inside the app's frame the title is drawn in the top
 * bar, and only the description and the actions stay in the page.
 */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  const heading = usePageHeading();
  const slot = useContext(TitleSlot);
  const h1 = (
    <h1 {...heading} className={cn("font-semibold", slot ? "truncate text-xl md:text-2xl" : "text-2xl")}>
      {title}
    </h1>
  );
  const hasRow = !slot || description || actions;

  return (
    <>
      {slot && createPortal(h1, slot)}
      {hasRow && (
        <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3 print:hidden", className)}>
          <div className="min-w-0">
            {!slot && h1}
            {description && <p className={cn("text-muted-foreground", !slot && "mt-1")}>{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
    </>
  );
}
