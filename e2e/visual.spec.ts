import { expect, test } from "@playwright/test";

/**
 * Layout snapshots of the main reading surfaces across the guide's viewport
 * matrix (section 12.4) in both colour schemes. The landing page is captured at
 * all three widths; the two data pages are captured at tablet and desktop only,
 * where their tables and gate cards change shape; a package detail page is
 * captured at all three widths, because its evidence grid is the densest
 * reading surface on the site; the 404 is captured at phone width.
 * Reduced motion freezes the aurora and the constellation so only layout and
 * palette are compared, and animations are disabled again by
 * `toHaveScreenshot`.
 *
 * `/packages/@astrojs__solid-js/` is the richest package record (the most
 * evidence rows), so it is the one most likely to catch a detail-page
 * regression.
 *
 * Run with `pnpm run test:visual`; baselines live in
 * `e2e/visual.spec.ts-snapshots/` and are generated in the Playwright Linux
 * container.
 */
const targets = [
  { name: "home", path: "/", widths: [375, 768, 1280] },
  { name: "packages", path: "/packages/", widths: [768, 1280] },
  { name: "health", path: "/health/", widths: [768, 1280] },
  { name: "package", path: "/packages/@astrojs__solid-js/", widths: [375, 768, 1280] },
  { name: "not-found", path: "/404.html", widths: [375] },
] as const;

// Baselines are produced on the Linux CI runner (see the design note); another
// host would compare against pixels that were never generated there.
test.skip(process.platform !== "linux", "Screenshot baselines are compared on Linux only.");

for (const target of targets) {
  for (const width of target.widths) {
    for (const scheme of ["dark", "light"] as const) {
      test(`${target.name} at ${width}px, ${scheme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await page.goto(target.path);
        // The hero entrance is CSS; reduced motion has already flattened it.
        await expect(page).toHaveScreenshot(`${target.name}-${scheme}-${width}.png`, {
          animations: "disabled",
          caret: "hide",
          maxDiffPixelRatio: 0.01,
          threshold: 0.2,
        });
      });
    }
  }
}
