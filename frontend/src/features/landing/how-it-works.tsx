import type { CSSProperties } from "react";
import network from "@/assets/rail-network.svg";
import { DetectionBoxes } from "@/components/detection-figure";
import { RailCrop } from "@/components/rail-crop";
import { SeverityMark } from "@/components/severity-mark";
import { StatusTrack } from "@/components/status-track";
import { landing } from "@/content/landing";
import { cropAspect } from "@/lib/boxes";
import { sampleUrl } from "@/lib/images";
import { REPO_URL } from "@/lib/links";
import { NETWORK_ASPECT, onNetwork } from "@/lib/network-frame";
import { REPAIR_STEPS } from "@/lib/severity";
import type { SampleSummary } from "@/lib/strip-frames";

const percent = (share: number) => `${share * 100}%`;

/** One field photo with the three steps drawn on it, then what happens to the finding. */
export function HowItWorks({ samples }: { samples: SampleSummary[] }) {
  const { title, steps, followUp } = landing.how;
  const field = samples.find(({ origin }) => origin === "field-photo");
  return (
    <section id="how" className="mx-auto max-w-6xl px-4 pb-16 md:pb-24">
      <h2 className="text-3xl font-semibold">{title}</h2>
      <div className="mt-8 grid items-start gap-x-12 gap-y-6 lg:grid-cols-[3fr,2fr]">
        {field && <FieldPhoto sample={field} />}
        <ol className="space-y-6">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <StepNumber number={index + 1} />
              <div>
                <h3 className="text-xl font-semibold">{step.title}</h3>
                <p className="mt-1 max-w-[46ch]">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-16 grid items-center gap-x-12 gap-y-6 lg:grid-cols-[3fr,2fr]">
        <div className="lg:order-2">
          <h3 className="text-xl font-semibold">{followUp.title}</h3>
          <p className="mt-1 max-w-[46ch]">{followUp.text}</p>
          <ol className="mt-5 space-y-2 text-base">
            {REPAIR_STEPS.map((status) => (
              <li key={status}>
                <StatusTrack status={status} />
              </li>
            ))}
          </ol>
        </div>
        <NetworkMap samples={samples} />
      </div>

      <p className="mt-10 max-w-[70ch]">
        {landing.stack.text}{" "}
        <a href={REPO_URL} className="text-link underline underline-offset-4 hover:no-underline">
          {landing.stack.link}
        </a>
      </p>
    </section>
  );
}

/** Ties a step to its place in the picture. Ink, because blue on a photo is the rail or a joint. */
function StepNumber({ number, style, onPhoto }: { number: number; style?: CSSProperties; onPhoto?: boolean }) {
  return (
    <span
      // In the text the list already counts.
      aria-hidden="true"
      style={style}
      className={
        onPhoto
          ? "absolute flex size-7 items-center justify-center border-2 border-[rgb(var(--photo-ink))] bg-white text-base font-semibold text-[rgb(var(--photo-ink))] md:size-8"
          : "flex size-8 shrink-0 items-center justify-center border-2 border-foreground bg-card font-semibold"
      }
    >
      {number}
    </span>
  );
}

/**
 * The photo with the rail outlined, and beside it the same rail turned upright. Both have the same scale, so the
 * upright rail is exactly as tall as the photo is wide.
 */
function FieldPhoto({ sample }: { sample: SampleSummary }) {
  const { photoAlt, cropAlt } = landing.how;
  const { imageSize, railBox, rotated, detections } = sample.result;
  const src = sampleUrl(sample.photo);
  const crop = { imageSize, railBox, rotated };
  const [, top] = railBox ?? [0, 0];
  const [x1] = detections[0].box;
  return (
    <div className="flex gap-3 md:gap-4">
      <div className="relative min-w-0 basis-0" style={{ flexGrow: imageSize[0] / imageSize[1] }}>
        <img
          src={src}
          alt={photoAlt}
          width={imageSize[0]}
          height={imageSize[1]}
          loading="lazy"
          decoding="async"
          className="h-auto w-full bg-muted"
        />
        <DetectionBoxes detections={[]} railBox={railBox} />
        <StepNumber onPhoto number={1} style={{ left: 0, top: percent(top), transform: "translateY(-100%)" }} />
      </div>
      <div className="relative min-w-0 basis-0" style={{ flexGrow: cropAspect(crop) }}>
        <RailCrop src={src} alt={cropAlt} detections={detections} loading="lazy" {...crop} />
        <StepNumber onPhoto number={2} style={{ left: 0, top: 0 }} />
        {/* Turned upright, a distance from the left of the photo becomes a distance from the top of the crop. */}
        <StepNumber onPhoto number={3} style={{ left: 0, top: percent(x1), transform: "translateY(-100%)" }} />
      </div>
    </div>
  );
}

/** The rail lines come from a small SVG used as a mask, so they take the colour of the theme. */
function NetworkMap({ samples }: { samples: SampleSummary[] }) {
  const { mapAlt, mapCaption } = landing.how.followUp;
  const mask = `url("${network}") center / contain no-repeat`;
  return (
    <figure>
      <div role="img" aria-label={mapAlt} className="relative bg-map-ground" style={{ aspectRatio: NETWORK_ASPECT }}>
        <div className="absolute inset-0 bg-muted-foreground" style={{ mask, WebkitMask: mask }} />
        {samples.map(({ id, location, result }) => {
          const { x, y } = onNetwork(location);
          return (
            result.primary?.severity && (
              <span
                key={id}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{ left: percent(x), top: percent(y) }}
              >
                <SeverityMark mark={result.primary.severity} size={20} outlined />
              </span>
            )
          );
        })}
      </div>
      <figcaption className="mt-2 text-base text-muted-foreground">
        {mapCaption} {landing.footer.mapCredit}.
      </figcaption>
    </figure>
  );
}
