import { SlidersHorizontal } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { cn } from "@/lib/utils";

interface FilterPanelProps {
  /** What is always on screen: the severity bar, or the search field. */
  lead: ReactNode;
  /** Number of filters in use, shown on the button because the filters themselves may be folded away. */
  active: number;
  onClear: () => void;
  /** The selects. */
  children: ReactNode;
  className?: string;
}

/** One row of filters on a wide screen. Below that, a button folds them out under the row. */
export function FilterPanel({ lead, active, onClear, children, className }: FilterPanelProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-3 xl:flex-nowrap", className)}>
      <div className="min-w-0 flex-1">{lead}</div>
      <Button
        variant="outline"
        className="max-md:w-11 max-md:px-0 xl:hidden"
        aria-expanded={open}
        aria-controls={id}
        aria-label={active ? ui.defects.filterActive(active) : ui.defects.filter}
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal aria-hidden="true" />
        <span className={cn(!active && "max-md:hidden")}>
          <span className="max-md:hidden">{ui.defects.filter}</span> {active > 0 && active}
        </span>
      </Button>
      <div
        id={id}
        className={cn(
          "grid basis-full grid-cols-2 gap-2 md:grid-cols-4 xl:flex xl:basis-auto",
          !open && "max-xl:hidden",
        )}
      >
        {children}
        {active > 0 && (
          <Button variant="ghost" onClick={onClear} className="px-3 text-link">
            {ui.defects.clearFilters}
          </Button>
        )}
      </div>
    </div>
  );
}
