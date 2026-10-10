import { useState } from "react";
import { ImageOff, Maximize2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { imageUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

interface DefectImageProps {
  imageId: string;
  alt: string;
  className?: string;
  /** Allow opening the full-size image in a dialog. */
  zoomable?: boolean;
}

export function DefectImage({ imageId, alt, className, zoomable = true }: DefectImageProps) {
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  if (failed) {
    return (
      <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}>
        <ImageOff className="h-6 w-6" />
      </div>
    );
  }

  const image = (
    <img
      src={imageUrl(imageId)}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn("bg-muted object-contain", className)}
    />
  );

  if (!zoomable) return image;
  return (
    <>
      <button
        type="button"
        className="group relative block w-full"
        onClick={() => setOpen(true)}
        aria-label={`Enlarge: ${alt}`}
      >
        {image}
        <span className="absolute right-2 top-2 rounded-md bg-black/50 p-1 text-white opacity-0 transition group-hover:opacity-100">
          <Maximize2 className="h-4 w-4" />
        </span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl p-2">
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          <img src={imageUrl(imageId)} alt={alt} className="max-h-[80vh] w-full rounded object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}
