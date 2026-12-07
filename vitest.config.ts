import { configDefaults, defineConfig } from "vitest/config";

/**
 * Vitest owns the unit and rendered-markup suite (`packages/**`, `site/test`,
 * `scripts`). The Playwright specs under `e2e/` match Vitest's default
 * `*.spec.ts` glob but need a browser, so they are excluded here and run with
 * `pnpm run test:e2e`.
 *
 * `.agents/` holds gitignored, locally installed agent skills. Some ship their
 * own `*.test.ts` files that assume a different test runner, so discovery over
 * the checkout would fail on them; the directory is not part of this project.
 */
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "e2e/**", ".agents/**"],
  },
});
