import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  // Saved copies of older engine versions live there.
  test: { exclude: [...configDefaults.exclude, "**/.generated/**"] },
});
