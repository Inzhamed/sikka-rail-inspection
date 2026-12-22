import { memo } from "react";
import { DefectRowContent, ROW } from "@/features/defects/defect-row";
import { ui } from "@/content/ui";
import { rowId } from "@/features/map/row-id";
import type { DefectSummary } from "@/lib/api/types";
import { cn } from "@/lib/utils";

interface DefectListProps {
  defects: DefectSummary[];
  /** The defect under the pointer, here or on the map. */
  activeId: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  originOf: (defect: DefectSummary) => string | null;
}

/** Every defect on the map, and the way to them without a mouse. */
export function DefectList({ defects, activeId, onSelect, onHover, originOf }: DefectListProps) {
  return (
    <ul aria-label={ui.map.listLabel} className="divide-y">
      {defects.map((defect) => (
        <Row
          key={defect.id}
          defect={defect}
          active={defect.id === activeId}
          origin={originOf(defect)}
          onSelect={onSelect}
          onHover={onHover}
        />
      ))}
    </ul>
  );
}

interface RowProps {
  defect: DefectSummary;
  active: boolean;
  origin: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

/** Remembers its last render: moving the pointer changes two rows, not all of them. */
const Row = memo(function Row({ defect, active, origin, onSelect, onHover }: RowProps) {
  return (
    <li>
      <button
        type="button"
        id={rowId(defect.id)}
        onClick={() => onSelect(defect.id)}
        onPointerEnter={(event) => event.pointerType === "mouse" && onHover(defect.id)}
        onPointerLeave={() => onHover(null)}
        onFocus={(event) => event.currentTarget.matches(":focus-visible") && onHover(defect.id)}
        onBlur={() => onHover(null)}
        // The outline is drawn inside, where the edge of the panel can't cut it off.
        className={cn(ROW, "focus-visible:-outline-offset-2", active && "bg-accent")}
      >
        <DefectRowContent defect={defect} origin={origin} />
      </button>
    </li>
  );
});
