import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useMeta } from "@/app/use-meta";
import { RailCrop } from "@/components/rail-crop";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { strings } from "@/features/inspect/strings";
import type { InspectionResult, RailCropMode } from "@/lib/api/types";
import { cropAspect } from "@/lib/boxes";

interface HowDecidedProps {
  src: string;
  result: InspectionResult;
  isStored: boolean;
  /** The setting this result was made with. */
  usedCrop: RailCropMode;
  /** The setting chosen for the next inspection. */
  railCrop: RailCropMode;
  onRailCropChange: (mode: RailCropMode) => void;
  onInspectAgain: () => void;
  isInspecting: boolean;
}

const MODES: RailCropMode[] = ["auto", "always", "never"];

function railSentence({ railDetection, rotated }: InspectionResult, usedCrop: RailCropMode): string {
  if (usedCrop === "never") return strings.cropOff;
  if (railDetection === "cropped") return rotated ? ui.inspect.railCroppedAndTurned : ui.inspect.railCropped;
  if (railDetection === "no_rail") return ui.inspect.noRail;
  return railDetection === "skipped" ? ui.inspect.railSkipped : ui.inspect.railNotFound;
}

/** For the person who doubts the result: what the model saw, what the score means, and another way to crop. */
export function HowDecided(props: HowDecidedProps) {
  const [isOpen, setOpen] = useState(false);
  return (
    <details className="group border-y" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">
        {ui.inspect.howDecided}
        <ChevronDown className="size-5 group-open:rotate-180" aria-hidden="true" />
      </summary>
      {isOpen && <Explanation {...props} />}
    </details>
  );
}

function Explanation(props: HowDecidedProps) {
  const { src, result, isStored, usedCrop, railCrop, onRailCropChange, onInspectAgain, isInspecting } = props;
  const { confidenceThreshold } = useMeta();
  const name = useId();
  const crop = { imageSize: result.imageSize, railBox: result.railBox, rotated: result.rotated };
  const isTall = cropAspect(crop) < 1;

  return (
    <div className="grid gap-x-6 gap-y-4 pb-5 pt-1 sm:grid-cols-[auto,1fr]">
      {result.railBox && (
        <figure className={isTall ? "flex gap-3 sm:block" : undefined}>
          <RailCrop
            src={src}
            alt={ui.inspect.closeUpCaption}
            detections={result.detections}
            className={isTall ? "h-72" : "w-full max-w-sm"}
            {...crop}
          />
          <figcaption className="max-w-[12ch] text-sm text-muted-foreground sm:mt-2">
            {ui.inspect.closeUpCaption}
          </figcaption>
        </figure>
      )}
      <div className="space-y-4 sm:col-start-2">
        <p className="max-w-[60ch]">
          {railSentence(result, usedCrop)} {result.primary && ui.inspect.scoreExplanation(confidenceThreshold)}
        </p>
        {!isStored && <p className="tabular-nums text-muted-foreground">{ui.inspect.timing(result.timingsMs.total)}</p>}
        <fieldset className="space-y-1">
          <legend className="mb-1 font-semibold">{ui.inspect.cropSetting}</legend>
          <p className="text-sm text-muted-foreground">{strings.cropNext}</p>
          {MODES.map((mode) => {
            const option = ui.inspect.cropOptions[mode];
            return (
              <label key={mode} className="flex cursor-pointer gap-3 py-1.5">
                <input
                  type="radio"
                  name={name}
                  className="mt-0.5 size-[1.125rem] shrink-0 accent-[rgb(var(--ring))]"
                  checked={mode === railCrop}
                  onChange={() => onRailCropChange(mode)}
                />
                <span>
                  {option.name}
                  <span className="block text-sm text-muted-foreground">{option.help}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <Button variant="outline" onClick={onInspectAgain} disabled={isInspecting}>
          {ui.inspect.inspectAgain}
        </Button>
      </div>
    </div>
  );
}
