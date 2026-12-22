import type { ReactNode } from "react";
import { RailStrip } from "@/components/rail-strip";
import { landing } from "@/content/landing";
import { AUTHOR_URL, REPO_URL } from "@/lib/links";
import { framesFromSamples, type SampleSummary } from "@/lib/strip-frames";
import { usePageHeading } from "@/lib/use-page-heading";

/**
 * The strip comes to rest on its last frames, so those are the field photo and a squat: what the headline promises.
 * Samples that are not listed go first.
 */
const FRAME_ORDER = ["squats-2", "joint-1", "ssquats-1", "healthy-1", "ssquats-2", "joint-2", "field-1", "squats-1"];

interface HeroProps {
  samples: SampleSummary[];
  onSelect: (sampleId: string) => void;
  /** The main button. */
  action: ReactNode;
}

/** On a phone the headline, the strip, the button and the byline share the first screen. */
export function Hero({ samples, onSelect, action }: HeroProps) {
  const { headline, text, byline, note, secondary, stripCaption, stripFrame, stripLabel } = landing.hero;
  const heading = usePageHeading();
  const ordered = [...samples].sort((a, b) => FRAME_ORDER.indexOf(a.id) - FRAME_ORDER.indexOf(b.id));
  return (
    <section className="pb-16 pt-6 md:pb-24 md:pt-12">
      <div className="mx-auto max-w-6xl px-4">
        <h1 {...heading} className="text-hero font-semibold">
          {headline.map((sentence) => (
            <span key={sentence} className="block text-balance">
              {/* The space is for the copy of this heading that has no lines: search results, screen readers. */}
              {sentence}{" "}
            </span>
          ))}
        </h1>
        <p className="mt-3 max-w-[62ch] md:mt-5 md:text-xl">{text}</p>
      </div>

      <RailStrip
        frames={framesFromSamples(ordered, stripFrame, { large: true })}
        label={stripLabel}
        onSelect={onSelect}
        className="mt-5 h-44 md:mt-8 md:h-[clamp(14rem,38vh,24rem)]"
      />

      <div className="mx-auto max-w-6xl px-4">
        <p className="mt-2 hidden text-base text-muted-foreground md:block">{stripCaption}</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-4 md:mt-6">
          {action}
          <a href={REPO_URL} className="hidden text-link underline underline-offset-4 hover:no-underline sm:inline">
            {secondary}
          </a>
          <p className="max-w-[44ch] text-base lg:ml-auto lg:text-right">
            {byline.before}
            <a href={AUTHOR_URL} className="whitespace-nowrap font-semibold underline underline-offset-4">
              {byline.name}
            </a>
          </p>
        </div>
        <p className="mt-3 text-base text-muted-foreground">{note}</p>
      </div>
    </section>
  );
}
