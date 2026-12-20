import { alphaTab } from "@coderline/alphatab-vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [alphaTab()],
  build: { chunkSizeWarningLimit: 1500 },
});
