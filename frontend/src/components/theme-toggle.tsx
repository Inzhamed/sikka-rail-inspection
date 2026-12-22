import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/app/theme";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";

/** Switches between light and dark. "Same as device" is in Settings and is the default. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const next = resolvedTheme === "dark" ? "light" : "dark";
  const Icon = next === "dark" ? Moon : Sun;
  return (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      onClick={() => setTheme(next)}
      aria-label={`${ui.nav.theme}: ${ui.nav.themes[next].toLowerCase()}`}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}
