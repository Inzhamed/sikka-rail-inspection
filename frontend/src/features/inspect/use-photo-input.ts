import { useEffect, useRef, useState } from "react";
import { useMeta } from "@/app/use-meta";
import { ui } from "@/content/ui";
import { readPhotoOrigin, UNKNOWN_ORIGIN } from "@/features/inspect/photo-origin";
import { NotAPhoto, preparePhoto, type PreparedPhoto } from "@/features/inspect/prepare-photo";

export const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

export interface PhotoInput {
  accept: (file: File | null | undefined) => void;
  /** A large photo is being made smaller. */
  isPreparing: boolean;
  /** A file is held over the page. */
  isDragging: boolean;
  /** Why the last file was refused. */
  problem: string | null;
  clearProblem: () => void;
}

/** Office apps add a picture of the text they copy. Someone who pastes text, or into a field, does not mean a photo. */
const isForText = ({ target, clipboardData }: ClipboardEvent) =>
  (target instanceof Element && target.closest("input, textarea, select, [contenteditable]") !== null) ||
  (clipboardData?.types.includes("text/plain") ?? false);

const isFileDrag = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/** Takes a photo from a button, from the clipboard, or dropped anywhere on the page, and refuses what cannot work. */
export function usePhotoInput(onPhoto: (photo: PreparedPhoto) => void): PhotoInput {
  const { maxUploadMb } = useMeta();
  const [isPreparing, setPreparing] = useState(false);
  const [isDragging, setDragging] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Counts the files, so a slow one does not replace the one chosen after it. */
  const latest = useRef(0);

  const accept = async (file: File | null | undefined) => {
    if (!file) return;
    const turn = ++latest.current;
    if (!ACCEPTED.includes(file.type)) return setProblem(ui.errors.photo.notAPhoto);
    setProblem(null);
    setPreparing(true);
    // Something else than a broken file went wrong, such as too little memory: let the server try the original.
    const [photo, origin] = await Promise.all([
      preparePhoto(file).catch((error) => (error instanceof NotAPhoto ? null : { file, size: null })),
      // From the original: a photo that was made smaller no longer says where and when it was taken.
      readPhotoOrigin(file).catch(() => UNKNOWN_ORIGIN),
    ]);
    if (turn !== latest.current) return;
    setPreparing(false);
    if (!photo) return setProblem(ui.errors.photo.notAPhoto);
    // After it was made smaller: a photo of 14 MB from a phone is usually fine.
    if (photo.file.size > maxUploadMb * 1024 * 1024) return setProblem(ui.errors.photo.tooLarge(maxUploadMb));
    onPhoto({ ...photo, origin });
  };

  const handler = useRef(accept);
  useEffect(() => {
    handler.current = accept;
  });

  useEffect(() => {
    const turns = latest;
    const onPaste = (event: ClipboardEvent) => {
      if (isForText(event)) return;
      const item = Array.from(event.clipboardData?.items ?? []).find(({ type }) => type.startsWith("image/"));
      if (item) void handler.current(item.getAsFile());
    };
    const onDragOver = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      // Without this the browser opens the file and the page is gone.
      event.preventDefault();
      setDragging(true);
    };
    const onDragLeave = (event: DragEvent) => {
      // Also fires between two elements of the page. Only leaving the window has nothing to go to.
      if (!event.relatedTarget) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      setDragging(false);
      void handler.current(event.dataTransfer?.files[0]);
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      // The page is gone: forget a photo that is still being prepared.
      turns.current++;
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  return {
    accept: (file) => void accept(file),
    isPreparing,
    isDragging,
    problem,
    clearProblem: () => setProblem(null),
  };
}
