import { Link } from "react-router";
import { useSession } from "@/app/services";
import { Nameplate } from "@/components/nameplate";
import { ThemeToggle } from "@/components/theme-toggle";
import { landing } from "@/content/landing";
import { AUTHOR_URL, MODEL_CARD_URL, REPO_URL } from "@/lib/links";
import { cn } from "@/lib/utils";

/** Tall enough to tap. */
const LINK = "flex min-h-11 items-center underline-offset-4 hover:underline";

export function LandingHeader() {
  const { links, navLabel, openApp, signIn } = landing.header;
  const { user } = useSession();
  const pages = [
    ["#how", links.how],
    ["#results", links.results],
    ["#limits", links.limits],
  ];
  return (
    <header className="sticky top-0 z-30 border-b bg-background">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:gap-6">
        <Link to="/" className="mr-auto">
          <Nameplate />
        </Link>
        <nav aria-label={navLabel} className="hidden gap-6 md:flex">
          {pages.map(([href, label]) => (
            <a key={href} href={href} className={LINK}>
              {label}
            </a>
          ))}
        </nav>
        <a href={REPO_URL} className={LINK}>
          {links.code}
        </a>
        <Link to={user ? "/map" : "/login"} className={LINK}>
          {user ? openApp : signIn}
        </Link>
        <ThemeToggle className="-mr-2" />
      </div>
    </header>
  );
}

export function LandingFooter() {
  const { name, credit, disclaimer, license, mapCredit, links } = landing.footer;
  const pages = [
    [REPO_URL, links.code],
    [MODEL_CARD_URL, links.modelCard],
    [AUTHOR_URL, links.author],
  ];
  return (
    <footer className="border-t">
      <div className="mx-auto grid max-w-6xl gap-x-8 gap-y-6 px-4 py-10 md:grid-cols-[2fr,3fr]">
        <div>
          <Nameplate className="h-16" label="" />
          <p className="mt-4 max-w-[34ch]">{name}</p>
        </div>
        <div className="max-w-[62ch] space-y-3 text-muted-foreground">
          <p>{credit}</p>
          <p>
            {disclaimer} {license}. {mapCredit}.
          </p>
          <ul className="flex flex-wrap gap-x-6">
            {pages.map(([href, label]) => (
              <li key={href}>
                <a href={href} className={cn(LINK, "text-link underline hover:no-underline")}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
