import { Link, useNavigate } from "react-router";
import { preloadPage } from "@/app/pages";
import { useSession } from "@/app/services";
import { Nameplate } from "@/components/nameplate";
import { RailStrip } from "@/components/rail-strip";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { landing } from "@/content/landing";
import { useSamples } from "@/features/inspect/queries";
import { AUTHOR_URL, MODEL_CARD_URL, REPO_URL } from "@/lib/links";
import { framesFromSamples } from "@/lib/strip-frames";
import { usePageHeading } from "@/lib/use-page-heading";

/** Working outline of the page. The landing screen builder replaces the layout and adds the scores. */
export default function LandingPage() {
  const { header, hero, how, results, limits, faq, footer } = landing;
  const { user, startDemo } = useSession();
  const navigate = useNavigate();
  const samples = useSamples();
  const heading = usePageHeading();

  const inspect = (sampleId?: string) => {
    startDemo();
    navigate(sampleId ? `/inspect?sample=${sampleId}` : "/inspect");
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Link to="/">
            <Nameplate />
          </Link>
          <nav aria-label={how.title} className="ml-auto hidden gap-5 md:flex">
            <a href="#how">{header.links.how}</a>
            <a href="#results">{header.links.results}</a>
            <a href="#limits">{header.links.limits}</a>
          </nav>
          <a href={REPO_URL} className="ml-auto md:ml-0">
            {header.links.code}
          </a>
          <Link to={user ? "/map" : "/login"}>{user ? header.openApp : header.signIn}</Link>
          <ThemeToggle />
        </div>
      </header>

      <main id="main" tabIndex={-1} className="space-y-16 pb-16 text-lg">
        <section className="space-y-6 pt-10">
          <div className="mx-auto max-w-6xl space-y-5 px-4">
            <h1 {...heading} className="max-w-[18ch] text-hero font-semibold">
              {hero.headline}
            </h1>
            <p className="max-w-[60ch]">{hero.text}</p>
            <div className="flex flex-wrap items-center gap-4">
              <Button
                size="lg"
                onClick={() => inspect()}
                onPointerEnter={() => preloadPage("/inspect")}
                onFocus={() => preloadPage("/inspect")}
              >
                {hero.primary}
              </Button>
              <p className="text-base text-muted-foreground">{hero.note}</p>
            </div>
          </div>
          <div className="h-40 md:h-56">
            {samples.data && (
              <RailStrip
                frames={framesFromSamples(samples.data, hero.stripAlt)}
                label={hero.stripLabel}
                onSelect={inspect}
                className="h-full"
              />
            )}
          </div>
          <p className="mx-auto max-w-6xl px-4 text-base text-muted-foreground">
            {hero.byline.before}
            <a href={AUTHOR_URL} className="text-foreground underline">
              {hero.byline.name}
            </a>
          </p>
        </section>

        <Section id="how" title={how.title}>
          <ol className="grid gap-6 md:grid-cols-3">
            {how.steps.map((step) => (
              <li key={step.title}>
                <h3 className="font-semibold">{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="results" title={results.title}>
          <p className="max-w-[60ch]">{results.intro}</p>
          <a href={MODEL_CARD_URL} className="text-link underline">
            {results.modelCard}
          </a>
        </Section>

        <Section id="limits" title={limits.title}>
          <ul className="max-w-[60ch] list-disc space-y-2 pl-5">
            {limits.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Section>

        <Section id="faq" title={faq.title}>
          <dl className="max-w-[60ch] space-y-4">
            {faq.items.map((item) => (
              <div key={item.question}>
                <dt className="font-semibold">{item.question}</dt>
                <dd>{item.answer}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </main>

      <footer className="border-t">
        <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-muted-foreground">
          <p>{footer.name}</p>
          <p>{footer.credit}</p>
          <p>
            {footer.disclaimer} {footer.license}. {footer.mapCredit}.
          </p>
        </div>
      </footer>
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mx-auto max-w-6xl space-y-4 px-4">
      <h2 className="text-3xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}
