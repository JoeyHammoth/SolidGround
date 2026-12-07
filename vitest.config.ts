import { configDefaults, defineConfig } from "vitest/config";

/**
 * Vitest owns the unit and rendered-markup suite (`packages/**`, `site/test`,
 * `scripts`). The Playwright specs under `e2e/` match Vitest's default
 * `*.spec.ts` glob but need a browser, so they are excluded here and run with
 * `pnpm run test:e2e`.
 */
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
});
