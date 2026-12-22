import { useState } from "react";
import { Drawer } from "@/components/drawer";
import { ui } from "@/content/ui";
import { DefectDetailView } from "@/features/defects/defect-detail";
import { rowId } from "@/features/map/row-id";

interface DetailDrawerProps {
  /** Null closes the drawer. */
  defectId: string | null;
  onClose: () => void;
}

/** The detail on screens without room for a panel. A file of its own, so wide screens don't load the drawer. */
export default function DetailDrawer({ defectId, onClose }: DetailDrawerProps) {
  // The defect stays in the drawer while it slides out.
  const [shown, setShown] = useState(defectId);
  if (defectId !== null && defectId !== shown) setShown(defectId);

  return (
    <Drawer
      open={defectId !== null}
      onOpenChange={(open) => !open && onClose()}
      onClosed={() => shown && document.getElementById(rowId(shown))?.focus()}
      title={ui.map.detail}
      hideTitle
      flush
    >
      {shown && <DefectDetailView id={shown} onClose={onClose} takeFocus />}
    </Drawer>
  );
}
