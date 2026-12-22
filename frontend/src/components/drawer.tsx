import type { ReactNode } from "react";
import {
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  Drawer as DrawerRoot,
} from "@/components/ui/drawer";

interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Hides the title on screen when the content starts with its own heading. */
  hideTitle?: boolean;
  children: ReactNode;
}

/** A panel that slides up from the bottom of a phone. Closes by dragging down, tapping outside or Escape. */
export function Drawer({ open, onOpenChange, title, description, hideTitle = false, children }: DrawerProps) {
  return (
    <DrawerRoot open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <DrawerContent className="max-h-[85dvh]" {...(!description && { "aria-describedby": undefined })}>
        <DrawerHeader className={hideTitle ? "sr-only" : "px-4 pb-2 text-left"}>
          <DrawerTitle>{title}</DrawerTitle>
          {description && <DrawerDescription>{description}</DrawerDescription>}
        </DrawerHeader>
        <div className="min-h-0 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </DrawerContent>
    </DrawerRoot>
  );
}
