import { expect, test } from "@playwright/test";

/**
 * Layout snapshots of the landing page across the guide's viewport matrix
 * (section 12.4) in both colour schemes. Reduced motion freezes the aurora and
 * the constellation so only layout and palette are compared, and animations
 * are disabled again by `toHaveScreenshot`.
 *
 * Run with `pnpm run test:visual`; baselines live in
 * `e2e/__screenshots__/` and are generated in the Playwright Linux container.
 */
const widths = [375, 768, 1280] as const;

// Baselines are produced on the Linux CI runner (see the design note); another
// host would compare against pixels that were never generated there.
test.skip(process.platform !== "linux", "Screenshot baselines are compared on Linux only.");

for (const width of widths) {
  for (const scheme of ["dark", "light"] as const) {
    test(`landing at ${width}px, ${scheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.goto("/");
      // The hero entrance is CSS; reduced motion has already flattened it.
      await expect(page).toHaveScreenshot(`home-${scheme}-${width}.png`, {
        animations: "disabled",
        caret: "hide",
        maxDiffPixelRatio: 0.01,
        threshold: 0.2,
      });
    });
  }
}
