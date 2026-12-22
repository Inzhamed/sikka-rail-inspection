import { Link } from "react-router";
import { Nameplate } from "@/components/nameplate";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { usePageHeading } from "@/lib/use-page-heading";

export default function NotFound() {
  const heading = usePageHeading();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto flex min-h-dvh max-w-lg flex-col items-start justify-center gap-4 p-6"
    >
      <Nameplate className="h-16" />
      <h1 {...heading} className="text-2xl font-semibold">
        {ui.notFound.title}
      </h1>
      <p className="text-muted-foreground">{ui.notFound.body}</p>
      <Button asChild>
        <Link to="/">{ui.notFound.action}</Link>
      </Button>
    </main>
  );
}
