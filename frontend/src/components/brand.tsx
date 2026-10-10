import { cn } from "@/lib/utils";

/** Two rails seen from above with a scan line crossing them. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-7 w-7", className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <g className="stroke-primary-foreground" strokeLinecap="round">
        <path d="M11 6v20M21 6v20" strokeWidth="2.4" />
        <path d="M8 10h16M8 16h16M8 22h16" strokeWidth="1.4" opacity="0.55" />
      </g>
      <path d="M5 18.5h22" stroke="#f97316" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function BrandName({ className }: { className?: string }) {
  return <span className={cn("font-semibold tracking-tight", className)}>Rail View Guardian</span>;
}
