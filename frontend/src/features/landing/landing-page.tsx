import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { samples, scores } from "virtual:landing-data";
import { preloadPage } from "@/app/pages";
import { useSession } from "@/app/services";
import { Button } from "@/components/ui/button";
import { landing } from "@/content/landing";
import { Comparison } from "@/features/landing/comparison";
import { Hero } from "@/features/landing/hero";
import { HowItWorks } from "@/features/landing/how-it-works";
import { Results } from "@/features/landing/results";
import { LandingFooter, LandingHeader } from "@/features/landing/site-frame";

/**
 * Everything on this page is known at build time: the text, the scores and the samples. The build writes it into
 * index.html (build/prerender.ts), and the page is complete while the server sleeps.
 */
export default function LandingPage() {
  const { lessons, comparison, faq, closing } = landing;
  const { startDemo } = useSession();
  const navigate = useNavigate();

  const inspect = (sampleId?: string) => {
    // First the session, so Inspect opens at once. The server can confirm it later.
    startDemo();
    navigate(sampleId ? `/inspect?sample=${sampleId}` : "/inspect");
  };
  const inspectButton = (
    <Button
      size="lg"
      className="w-full sm:w-auto"
      onClick={() => inspect()}
      onPointerEnter={() => preloadPage("/inspect")}
      onFocus={() => preloadPage("/inspect")}
    >
      {landing.hero.primary}
    </Button>
  );

  return (
    <>
      <LandingHeader />
      <main id="main" tabIndex={-1} className="text-lg">
        <Hero samples={samples} onSelect={inspect} action={inspectButton} />
        <HowItWorks samples={samples} />
        <Results scores={scores} />

        <Section title={lessons.title}>
          <Entries items={lessons.items(scores).map(({ title, text }) => ({ term: title, text }))} />
        </Section>

        <Section title={comparison.title} intro={comparison.intro(scores)}>
          <Comparison scores={scores} />
        </Section>

        <Section id="faq" title={faq.title}>
          <Entries items={faq.items.map(({ question, answer }) => ({ term: question, text: answer }))} />
        </Section>

        <Section title={closing.title} intro={closing.text}>
          {inspectButton}
        </Section>
      </main>
      <LandingFooter />
    </>
  );
}

function Section({ id, title, intro, children }: { id?: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-16 md:pb-24">
      <h2 className="text-3xl font-semibold">{title}</h2>
      {intro && <p className="mt-3 max-w-[62ch]">{intro}</p>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

/** A short statement with its explanation. Side by side when there is room, so the statements can be skimmed. */
function Entries({ items }: { items: { term: string; text: string }[] }) {
  return (
    <dl className="border-b">
      {items.map(({ term, text }) => (
        <div key={term} className="gap-x-8 border-t py-5 md:grid md:grid-cols-[2fr,3fr]">
          <dt className="font-semibold">{term}</dt>
          <dd className="mt-1 max-w-[62ch] md:mt-0">{text}</dd>
        </div>
      ))}
    </dl>
  );
}
