import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { local } from "@/lib/storage";

export type Theme = "light" | "dark" | "system";

interface ThemeState {
  /** What the person chose. */
  theme: Theme;
  /** What is on screen. */
  resolvedTheme: "light" | "dark";
  setTheme: (theme: Theme) => void;
}

/** index.html reads the same key before the first paint, so the page never flashes in the other theme. */
const STORAGE_KEY = "sikka.theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

const ThemeContext = createContext<ThemeState | null>(null);

/** The landing page is also rendered at build time (src/prerender.tsx), where there is no visitor to ask. */
const isPrerender = typeof window === "undefined";

function storedTheme(): Theme {
  if (isPrerender) return "system";
  const stored = local.get(STORAGE_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState(storedTheme);
  const [systemDark, setSystemDark] = useState(() => !isPrerender && window.matchMedia(DARK_QUERY).matches);

  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const resolvedTheme = theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolvedTheme === "dark");
  }, [resolvedTheme]);

  const value = useMemo<ThemeState>(
    () => ({
      theme,
      resolvedTheme,
      setTheme: (next) => {
        if (next === "system") local.remove(STORAGE_KEY);
        else local.set(STORAGE_KEY, next);
        setThemeState(next);
      },
    }),
    [theme, resolvedTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeState {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("ThemeProvider is missing");
  return context;
}
