import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, "");
  // "/" locally; set VITE_BASE_PATH=/rail-view-guardian/ when deploying to GitHub Pages.
  const base = env.VITE_BASE_PATH || "/";
  // Link previews (LinkedIn, X...) need absolute URLs in the Open Graph tags.
  const siteUrl = env.VITE_SITE_URL || base;
  return {
    plugins: [react(), { name: "site-url", transformIndexHtml: (html) => html.replaceAll("__SITE_URL__", siteUrl) }],
    base,
    server: { port: 5173 },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
