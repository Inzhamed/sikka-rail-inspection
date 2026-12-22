import { SIKKA_AR_PATH, SIKKA_AR_WIDTH, SIKKA_LATIN_PATH, SIKKA_LATIN_WIDTH } from "@/components/nameplate-path";
import { ui } from "@/content/ui";
import { cn } from "@/lib/utils";

/** A word as an outline: 100 units tall, `width` units wide, starting at 0,0. */
interface WordOutline {
  path: string;
  width: number;
}

interface NameplateProps {
  arabic?: WordOutline;
  latin?: WordOutline;
  /** Read by screen readers. Pass "" when the name is written next to it. */
  label?: string;
  /** Set the height here, the width follows. */
  className?: string;
}

const ARABIC: WordOutline = { path: SIKKA_AR_PATH, width: SIKKA_AR_WIDTH };
const LATIN: WordOutline = { path: SIKKA_LATIN_PATH, width: SIKKA_LATIN_WIDTH };

const WIDTH = 160;
const HEIGHT = 112;
const INSET = 7;
const GAP_AT = 104;

/** The keyline, drawn as one line that starts and ends at the gap in the bottom edge: a rail joint. */
const KEYLINE = `M${GAP_AT + 5} ${HEIGHT - INSET}H${WIDTH - INSET}V${INSET}H${INSET}V${HEIGHT - INSET}H${GAP_AT - 5}`;

function Word({ word, height, top }: { word: WordOutline; height: number; top: number }) {
  const scale = height / 100;
  return <path d={word.path} transform={`translate(${(WIDTH - word.width * scale) / 2} ${top}) scale(${scale})`} />;
}

/** The wordmark: a station sign with the Arabic name above the Latin one. */
export function Nameplate({ arabic = ARABIC, latin = LATIN, label = ui.app.name, className }: NameplateProps) {
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={cn("h-11 w-auto shrink-0", className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <rect width={WIDTH} height={HEIGHT} rx="5" className="fill-primary" />
      <path d={KEYLINE} fill="none" stroke="#fff" strokeWidth="3" />
      <g fill="#fff">
        <Word word={arabic} height={38} top={20} />
        <Word word={latin} height={25} top={67} />
      </g>
    </svg>
  );
}
