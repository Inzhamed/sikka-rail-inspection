import { Camera, ImagePlus } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { ACCEPTED } from "@/features/inspect/use-photo-input";

interface FileButtonProps extends Omit<ButtonProps, "onClick"> {
  label: string;
  onFile: (file: File | undefined) => void;
  /** Opens the camera instead of the files, on devices that have one. */
  camera?: boolean;
  children: ReactNode;
}

/** A button that opens the device's own file or camera window. */
export function FileButton({ label, onFile, camera = false, children, ...button }: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" {...button} onClick={() => input.current?.click()}>
        {children}
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED.join(",")}
        capture={camera ? "environment" : undefined}
        aria-label={label}
        className="hidden"
        onChange={(event) => {
          onFile(event.target.files?.[0]);
          // Choosing the same file again must count as a change.
          event.target.value = "";
        }}
      />
    </>
  );
}

/** The camera first on a device held in the hand, where it is what most people want. */
export function PhotoButtons({ onFile, disabled }: { onFile: (file: File | undefined) => void; disabled?: boolean }) {
  return (
    <div className="flex w-full flex-wrap gap-3">
      <div className="hidden w-full sm:w-auto [@media(pointer:coarse)]:block">
        <FileButton
          camera
          label={ui.inspect.takePhoto}
          onFile={onFile}
          disabled={disabled}
          size="lg"
          className="w-full"
        >
          <Camera aria-hidden="true" />
        </FileButton>
      </div>
      <FileButton
        label={ui.inspect.chooseFile}
        onFile={onFile}
        disabled={disabled}
        size="lg"
        className="w-full sm:w-auto [@media(pointer:coarse)]:border [@media(pointer:coarse)]:border-input [@media(pointer:coarse)]:bg-card [@media(pointer:coarse)]:text-foreground"
      >
        <ImagePlus aria-hidden="true" />
      </FileButton>
    </div>
  );
}
