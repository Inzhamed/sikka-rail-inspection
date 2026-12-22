import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

/** Tokens are RGB channels in src/styles/tokens.css. */
const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const pair = (name: string, foreground: string) => ({ DEFAULT: token(name), foreground: token(foreground) });

export default {
  darkMode: ["class"],
  content: {
    // Paths are relative to this file, not the working directory.
    relative: true,
    files: [
      "./index.html",
      "./src/**/*.{ts,tsx}",
      ...(process.env.NODE_ENV === "production" ? ["!./src/dev/**"] : []),
      "!./src/**/*.test.tsx",
    ],
  },
  theme: {
    // px / line height from the design system. "base" is the app text, "lg" the landing page body.
    fontSize: {
      sm: ["0.8125rem", "1.125rem"],
      base: ["0.9375rem", "1.375rem"],
      lg: ["1.0625rem", "1.625rem"],
      xl: ["1.25rem", "1.625rem"],
      "2xl": ["1.625rem", "1.875rem"],
      "3xl": ["2.25rem", "2.5rem"],
      hero: ["clamp(2.25rem, 6vw, 4rem)", "1.05"],
    },
    fontWeight: { normal: "400", semibold: "600" },
    borderRadius: {
      none: "0",
      DEFAULT: "var(--radius-control)",
      lg: "var(--radius-float)",
      full: "9999px",
    },
    boxShadow: { none: "none", float: "var(--shadow-float)" },
    extend: {
      fontFamily: { sans: ["DINish", "DINish fallback", "system-ui", "sans-serif"] },
      colors: {
        background: token("background"),
        foreground: token("foreground"),
        card: pair("card", "foreground"),
        popover: pair("card", "foreground"),
        muted: pair("muted", "muted-foreground"),
        secondary: pair("muted", "foreground"),
        accent: pair("accent", "foreground"),
        primary: pair("primary", "primary-foreground"),
        // Errors and delete buttons are ink on purpose: red is reserved for damage.
        destructive: pair("foreground", "background"),
        border: token("border"),
        input: token("input"),
        ring: token("ring"),
        link: token("ring"),
        "map-ground": token("map-ground"),
        severity: {
          critical: token("severity-critical"),
          high: token("severity-high"),
          medium: token("severity-medium"),
          low: token("severity-low"),
          resolved: token("severity-resolved"),
        },
      },
      keyframes: {
        // The reading line that crosses a photo while the model works.
        scan: { from: { transform: "translateY(0)" }, to: { transform: "translateY(calc(100% - 2px))" } },
      },
      animation: { scan: "scan 1.6s ease-in-out infinite alternate" },
    },
  },
  plugins: [animate],
} satisfies Config;
