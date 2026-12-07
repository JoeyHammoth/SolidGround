import { defineConfig } from "@playwright/test";

/**
 * Browser checks for the built site. The `checks` project drives the system
 * Chrome (`channel: "chrome"`), so CI needs no browser download; Astro's own
 * preview server serves `site/dist`, which must be built first
 * (`pnpm run site:build`).
 *
 * The `visual` project commits screenshot baselines for the landing page at
 * three widths in both colour schemes. Those baselines are generated and
 * compared on the Linux CI runner, because pixel output depends on the host's
 * font rasteriser; other platforms skip the comparison rather than report
 * failures. See docs/design/site-and-docs-theme.md.
 *
 * The `pace` project is a frame-pacing budget. It gets its own project so the
 * browser checks never run beside it: measuring frame intervals while other
 * tests compete for the runner's CPU would grade the machine, not the page.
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
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "checks",
      testIgnore: [/visual\.spec\.ts/, /frame-pacing\.spec\.ts/],
      use: { channel: "chrome" },
    },
    {
      name: "pace",
      testMatch: /frame-pacing\.spec\.ts/,
      use: { channel: "chrome" },
    },
    {
      name: "visual",
      testMatch: /visual\.spec\.ts/,
      use: { browserName: "chromium" },
    },
  ],
  webServer: {
    command: `site/node_modules/.bin/astro preview --root site --port ${port} --host 127.0.0.1`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
