import type { Ref } from "react";
import { InlineNotice } from "@/components/inline-notice";
import { SeverityMark } from "@/components/severity-mark";
import { photoWarning } from "@/content/photo-problems";
import { ui } from "@/content/ui";
import { strings } from "@/features/inspect/strings";
import type { InspectionResult } from "@/lib/api/types";
import { severityLabel } from "@/lib/severity";
import { cn } from "@/lib/utils";

interface VerdictProps {
  result: InspectionResult;
  /** Which finding the close-up shows. */
  focus: number;
  onFocusChange: (index: number) => void;
  headingRef: Ref<HTMLHeadingElement>;
}

/** Under this score, more than half of the model's own doubt is against the result. The text then says so. */
const UNSURE_UNDER = 0.5;

const classCopy = (label: string) =>
  ui.classes[label as keyof typeof ui.classes] as { name: string; explanation: string; caveat?: string } | undefined;

/** What was found, in words. The heading takes the focus when a result arrives, which also announces it. */
export function Verdict({ result, focus, onFocusChange, headingRef }: VerdictProps) {
  const { verdict, primary, detections, photoProblems } = result;
  const copy = ui.verdict[verdict];
  // The text about joints already says what a joint is.
  const about = verdict === "damage" && primary ? classCopy(primary.label) : undefined;
  const shown = primary ?? detections[0];
  const isUnsure = shown !== undefined && shown.confidence < UNSURE_UNDER;
  const name = primary?.displayName ?? "";
  const warning = photoWarning(photoProblems);
  // "Needs repair" is too much to say about a guess, or about damage in a photo where the model invents some.
  const maybeNoDamage = verdict === "damage" && photoProblems.includes("noisy");
  const isGuess = isUnsure || maybeNoDamage;
  const title = typeof copy.title === "string" ? copy.title : isGuess ? strings.unsure.title(name) : copy.title(name);
  const doubt = isUnsure && verdict !== "nothing_found" && strings.unsure[verdict];

  return (
    <section className="space-y-3">
      <div>
        <h2
          ref={headingRef}
          tabIndex={-1}
          data-page-heading=""
          className="flex scroll-mt-20 items-center gap-3 text-2xl font-semibold"
        >
          {primary?.severity && <SeverityMark mark={primary.severity} size={26} />}
          {title}
        </h2>
        {shown && (
          <p className="mt-1 font-semibold">
            {verdict === "damage" && shown.severity && `${ui.severity.label}: ${severityLabel(shown.severity)}. `}
            {verdict === "joint" && `${copy.label}. `}
            {ui.inspect.score(shown.confidence)}.
          </p>
        )}
      </div>
      {warning && (
        <InlineNotice>
          {warning} {strings.betterPhoto}
        </InlineNotice>
      )}
      <p className="max-w-[60ch] empty:hidden lg:text-lg">
        {/* "The model can miss damage" is always true. */}
        {[doubt, (verdict === "healthy" || !(doubt || maybeNoDamage)) && copy.body].filter(Boolean).join(" ")}
      </p>
      {about && (
        <p className="max-w-[60ch] text-muted-foreground">
          {about.explanation} {about.caveat}
        </p>
      )}

      {detections.length > 1 && (
        <ul aria-label={strings.findings} className="border-y">
          {detections.map((detection, index) => (
            <li key={index} className="border-t first:border-t-0">
              <button
                type="button"
                aria-pressed={index === focus}
                onClick={() => onFocusChange(index)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2 px-2 text-left hover:bg-accent md:min-h-10",
                  index === focus && "bg-accent font-semibold",
                )}
              >
                {detection.severity && <SeverityMark mark={detection.severity} size={14} />}
                {detection.displayName}
                <span className="ml-auto text-muted-foreground">{ui.inspect.score(detection.confidence)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What the page can answer, for the space where the answer will be. */
export function KnownClasses() {
  const classes = [
    ["high", ui.classes.Squats],
    ["medium", ui.classes.SSquats],
    ["low", ui.classes.Joint],
  ] as const;
  return (
    <section>
      <h2 className="text-xl font-semibold">{strings.choices}</h2>
      <dl className="mt-3 border-b">
        {classes.map(([severity, { name, explanation }]) => (
          <div key={name} className="grid grid-cols-[1.25rem,1fr] gap-x-3 border-t py-3">
            <dt className="contents font-semibold">
              <SeverityMark mark={severity} size={18} className="mt-0.5" />
              <span>{name}</span>
            </dt>
            <dd className="col-start-2 text-muted-foreground">{explanation}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
