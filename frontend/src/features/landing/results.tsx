import { landing, type ResultRow } from "@/content/landing";
import type { Measured, Scores } from "@/content/scores";
import { MODEL_CARD_URL } from "@/lib/links";

export function Results({ scores }: { scores: Scores }) {
  const { results, limits } = landing;
  return (
    <div className="mx-auto grid max-w-6xl gap-x-16 px-4 lg:grid-cols-[3fr,2fr]">
      <section id="results" className="pb-16 md:pb-24">
        <h2 className="text-3xl font-semibold">{results.title}</h2>
        <p className="mt-3 max-w-[62ch]">{results.intro}</p>
        <dl className="mt-4 max-w-[62ch] space-y-1 text-base">
          {results.metrics.map(({ name, text }) => (
            <div key={name} className="grid grid-cols-[5rem,1fr] gap-x-2">
              <dt className="font-semibold">{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <dl className="mt-8 border-b">
          {results.rows(scores).map((row) => (
            <Row key={row.label} {...row} />
          ))}
        </dl>
        <p className="mt-6 max-w-[62ch]">
          {results.reading(scores)}{" "}
          <a href={MODEL_CARD_URL} className="text-link underline underline-offset-4 hover:no-underline">
            {results.modelCard}
          </a>
        </p>
      </section>

      <section id="limits" className="pb-16 md:pb-24">
        <h2 className="text-3xl font-semibold">{limits.title}</h2>
        <ul className="mt-8 max-w-[62ch] border-b">
          {limits.items.map((item) => (
            <li key={item} className="border-t py-4">
              {item}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Row({ label, value, measure, text, score }: ResultRow) {
  return (
    <div className="border-t py-5">
      <dt className="text-xl font-semibold">{label}</dt>
      <dd className="mt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
          <strong className="text-3xl font-semibold tabular-nums">{value}</strong>
          <span className="text-base tabular-nums text-muted-foreground">{measure}</span>
        </div>
        {score && <Scale {...score} />}
        <p className="mt-2 max-w-[62ch]">{text}</p>
      </dd>
    </div>
  );
}

const percent = (share: number) => `${share * 100}%`;

/** Where the score lies between 0 and 1, and how far it could move. The same numbers are written above it. */
function Scale({ value, low, high }: Measured) {
  return (
    <div aria-hidden="true" className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
      0
      <div className="relative h-4 flex-1">
        <div className="absolute inset-x-0 top-1/2 h-px bg-input" />
        <div
          className="absolute inset-y-1 bg-muted-foreground/50"
          style={{ left: percent(low), width: percent(high - low) }}
        />
        <div className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-foreground" style={{ left: percent(value) }} />
      </div>
      1
    </div>
  );
}
