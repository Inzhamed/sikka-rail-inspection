import { ImagePlus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMeta } from "@/app/use-meta";
import { InlineNotice } from "@/components/inline-notice";
import { ui } from "@/content/ui";
import { cn } from "@/lib/utils";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

interface ImageDropzoneProps {
  onFile: (file: File) => void;
  disabled?: boolean;
}

/** Choose, drop or paste a photo. Files the server would refuse are refused here, with the reason. */
export function ImageDropzone({ onFile, disabled }: ImageDropzoneProps) {
  const { maxUploadMb } = useMeta();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const accept = useCallback(
    (file: File | null | undefined) => {
      if (!file) return;
      if (!ACCEPTED.includes(file.type)) return setProblem(ui.errors.photo.notAPhoto);
      if (file.size > maxUploadMb * 1024 * 1024) return setProblem(ui.errors.photo.tooLarge(maxUploadMb));
      setProblem(null);
      onFile(file);
    },
    [onFile, maxUploadMb],
  );

  useEffect(() => {
    if (disabled) return;
    const onPaste = (event: ClipboardEvent) => {
      const item = Array.from(event.clipboardData?.items ?? []).find(({ type }) => type.startsWith("image/"));
      if (item) accept(item.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [accept, disabled]);

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          accept(event.dataTransfer.files[0]);
        }}
        className={cn(
          "flex w-full flex-col items-center gap-2 rounded border border-dashed border-input bg-card p-8 text-center hover:bg-accent disabled:opacity-50",
          dragging && "border-primary bg-accent",
        )}
      >
        <ImagePlus className="size-7" aria-hidden="true" />
        <span className="font-semibold">{ui.inspect.chooseFile}</span>
        <span className="text-sm text-muted-foreground">
          {ui.inspect.drop}. {ui.inspect.formats(maxUploadMb)}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED.join(",")}
        aria-label={ui.inspect.chooseFile}
        className="hidden"
        onChange={(event) => {
          accept(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {problem && <InlineNotice tone="problem">{problem}</InlineNotice>}
    </div>
  );
}
