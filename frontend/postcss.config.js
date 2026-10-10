import { fileURLToPath } from "node:url";

// Resolve the Tailwind config next to this file so builds work from any working directory.
export default {
  plugins: {
    tailwindcss: { config: fileURLToPath(new URL("./tailwind.config.ts", import.meta.url)) },
    autoprefixer: {},
  },
};
