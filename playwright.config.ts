import { defineConfig } from "@playwright/test";

/**
 * Browser checks for the built site. The suite drives the system Chrome
 * (`channel: "chrome"`) so CI needs no browser download; Astro's own preview
 * server serves `site/dist`, which must be built first (`pnpm run site:build`).
 *
 * These checks assert computed styles and rendered text rather than committing
 * screenshots: pixel baselines depend on the host's font rasteriser, and a
 * readiness tracker should not fail on antialiasing. Visual review is manual —
 * see docs/design/site-and-docs-theme.md.
 */
const port = Number(process.env.PLAYWRIGHT_PORT ?? 4321);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: {
    baseURL,
    channel: "chrome",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `site/node_modules/.bin/astro preview --root site --port ${port} --host 127.0.0.1`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
