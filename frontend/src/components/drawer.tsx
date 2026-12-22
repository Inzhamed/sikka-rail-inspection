import type { ReactNode } from "react";
import {
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  Drawer as DrawerRoot,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Hides the title on screen when the content starts with its own heading. */
  hideTitle?: boolean;
  /** Lets the content reach the edges, for a photo or a header of its own. */
  flush?: boolean;
  /** Where the focus goes after closing. Without it, back to what had it before. */
  onClosed?: () => void;
  children: ReactNode;
}

/** The slide takes 220 ms instead of vaul's own half second. */
const TIMING = { animationDuration: "220ms", transitionDuration: "220ms" };

/** A panel that slides up from the bottom of a phone. Closes by dragging down, tapping outside or Escape. */
export function Drawer(props: DrawerProps) {
  const { open, onOpenChange, title, description, hideTitle = false, flush = false, onClosed, children } = props;
  return (
    <DrawerRoot open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <DrawerContent
        className="mx-auto max-h-[88dvh] md:max-w-md"
        style={TIMING}
        onCloseAutoFocus={(event) => {
          if (!onClosed) return;
          event.preventDefault();
          onClosed();
        }}
        {...(!description && { "aria-describedby": undefined })}
      >
        <DrawerHeader className={hideTitle ? "sr-only" : "px-4 pb-2 text-left"}>
          <DrawerTitle>{title}</DrawerTitle>
          {description && <DrawerDescription>{description}</DrawerDescription>}
        </DrawerHeader>
        <div
          className={cn(
            "min-h-0 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]",
            flush ? "mt-1" : "px-4",
          )}
        >
          {children}
        </div>
      </DrawerContent>
    </DrawerRoot>
  );
}
