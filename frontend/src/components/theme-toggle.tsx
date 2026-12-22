import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTheme } from "@/app/theme";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";

const noChanges = () => () => undefined;
const isTrue = () => true;
const isFalse = () => false;

/** Switches between light and dark. "Same as device" is in Settings and is the default. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  // The prerendered page does not know the theme, so the first render must not either. The icon follows the class that
  // index.html sets before the first paint.
  const isLive = useSyncExternalStore(noChanges, isTrue, isFalse);
  const next = isLive && resolvedTheme === "dark" ? "light" : "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      onClick={() => setTheme(next)}
      aria-label={`${ui.nav.theme}: ${ui.nav.themes[next].toLowerCase()}`}
    >
      <Moon aria-hidden="true" className="dark:hidden" />
      <Sun aria-hidden="true" className="hidden dark:block" />
    </Button>
  );
}
