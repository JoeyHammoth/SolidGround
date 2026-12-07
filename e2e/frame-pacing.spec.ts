import { expect, test } from "@playwright/test";

/**
 * A frame-pacing budget for the site's reading surfaces: the landing page, the
 * packages index and a package detail page.
 *
 * The 2026-12-07 performance pass removed per-frame decoration (a blurred and
 * animated aurora, a sticky `backdrop-filter`, infinite SVG loops, an animated
 * `@property` gradient) after readers reported the site felt laggy. Every one
 * of those costs was a smoothness regression that Lighthouse and the payload
 * budget could not see, so this test watches the thing a reader feels: the
 * interval between animation frames while the page scrolls. The two data pages
 * were added afterwards because they are the densest reading surfaces on the
 * site and share the same layout shell.
 *
 * Method: three passes over each page at display size, sampling
 * `requestAnimationFrame` deltas while stepping the scroll in-page in
 * wheel-sized increments. Stepping it from script puts Chrome on its
 * main-thread scroll path, which repaints the document every frame and is
 * harsher than a composited wheel gesture, so the budget is loose on purpose.
 * The best pass is graded, because a shared CI runner occasionally loses a
 * frame to the scheduler and best-of-three measures whether the page can be
 * smooth rather than whether the runner was quiet.
 *
 * The budget is deliberately loose — it is a gross-regression guard, not a
 * benchmark. The pre-fix landing page scrolled at ~13 fps with a 916 ms frame;
 * a healthy page here stays at 60 fps and never misses a frame.
 *
 * `/packages/@astrojs__solid-js/` is the richest package record (the most
 * evidence rows), matching the page the visual baselines capture.
 *
 * Each page is measured twice: at the desktop reading size and at phone size
 * (375 × 812 at DPR 2), because the one-column phone layout repaints a
 * different amount of content per step and is what most readers scroll. The
 * phone pass is a width check, not the throttled hardware profile documented
 * in docs/design/site-and-docs-theme.md: CPU throttling would make this guard
 * depend on the runner rather than the page.
 *
 * Each page is also sampled at rest, because decoration that burns the main
 * thread while nobody touches the page is invisible to a scroll-only budget.
 * The live pill's `box-shadow` pulse, for example, repainted the landing page
 * about 90 times per 1.5 s of idle time. The idle pass samples the same frame
 * intervals with no input and no scrolling, reusing the same budget so there
 * is one set of thresholds to reason about.
 */
const BUDGET = {
  /** 95th-percentile frame interval, in ms. 66 ms is ~15 fps at p95. */
  p95: 66,
  /** Slowest single frame, in ms. The pre-fix page hit 916 ms. */
  max: 400,
} as const;

/** The pages the budget watches, in the order a reader meets them. */
const PAGES = [
  { name: "landing page", path: "/" },
  { name: "packages index", path: "/packages/" },
  { name: "package detail", path: "/packages/@astrojs__solid-js/" },
] as const;

/** The two layouts the budget watches: desktop reading size and phone size. */
const VIEWPORTS = [
  { label: "desktop", width: 1280, height: 900, deviceScaleFactor: 1 },
  { label: "phone", width: 375, height: 812, deviceScaleFactor: 2 },
] as const;

type Pace = { frames: number; p50: number; p95: number; max: number };

function pace(deltas: number[]): Pace {
  const sorted = [...deltas].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
  return {
    frames: deltas.length,
    p50: Number(at(0.5).toFixed(1)),
    p95: Number(at(0.95).toFixed(1)),
    max: Number(Math.max(...deltas).toFixed(1)),
  };
}

for (const view of VIEWPORTS) {
  test.describe(`at ${view.label} size`, () => {
    test.use({
      viewport: { width: view.width, height: view.height },
      deviceScaleFactor: view.deviceScaleFactor,
    });

    for (const target of PAGES) {
      test(`scrolls the ${target.name} without long frames`, async ({ page }) => {
        await page.goto(target.path);
        // A programmatic scroll would otherwise ride the site's smooth-scroll
        // setting and animate each step instead of landing on it.
        await page.addStyleTag({ content: "html{scroll-behavior:auto!important}" });
        // Let the fonts swap and any one-shot entrance finish.
        await page.waitForTimeout(1200);

        const passes: (Pace & { scrolled: number })[] = [];
        for (let pass = 0; pass < 3; pass += 1) {
          if (pass > 0) {
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.waitForTimeout(250);
          }
          const sample = await page.evaluate(async () => {
            const deltas: number[] = [];
            let last = performance.now();
            const start = last;
            const from = window.scrollY;
            await new Promise<void>((resolve) => {
              let step = 0;
              const tick = (now: number) => {
                deltas.push(now - last);
                last = now;
                if (step % 2 === 0) window.scrollBy(0, 26);
                step += 1;
                if (now < start + 1600) requestAnimationFrame(tick);
                else resolve();
              };
              requestAnimationFrame(tick);
            });
            deltas.shift();
            return { deltas, scrolled: window.scrollY - from };
          });
          passes.push({ ...pace(sample.deltas), scrolled: sample.scrolled });
        }

        console.log(
          `frame pacing (${target.path}, ${view.label}): ${passes.map((pass) => JSON.stringify(pass)).join("\n  ")}`,
        );

        // Best pass by p95, then by slowest frame.
        const best = passes.reduce((a, b) =>
          b.p95 < a.p95 || (b.p95 === a.p95 && b.max < a.max) ? b : a,
        );

        // A page that did not move would always look smooth; refuse that pass.
        expect(
          best.scrolled,
          `the ${target.name} did not scroll at ${view.label} size, so the sample is meaningless`,
        ).toBeGreaterThan(800);
        expect(best.frames, "too few frames sampled to judge pacing").toBeGreaterThan(30);
        expect(
          best.p95,
          `p95 frame interval ${best.p95} ms exceeds the ${BUDGET.p95} ms budget at ${view.label} size (${JSON.stringify(best)})`,
        ).toBeLessThanOrEqual(BUDGET.p95);
        expect(
          best.max,
          `slowest frame ${best.max} ms exceeds the ${BUDGET.max} ms budget at ${view.label} size (${JSON.stringify(best)})`,
        ).toBeLessThanOrEqual(BUDGET.max);
      });
    }

    for (const target of PAGES) {
      test(`stays smooth on the ${target.name} while idle`, async ({ page }) => {
        await page.goto(target.path);
        // Let the fonts swap and any one-shot entrance finish.
        await page.waitForTimeout(1200);

        const passes: Pace[] = [];
        for (let pass = 0; pass < 3; pass += 1) {
          const deltas = await page.evaluate(async () => {
            const values: number[] = [];
            let last = performance.now();
            const start = last;
            await new Promise<void>((resolve) => {
              const tick = (now: number) => {
                values.push(now - last);
                last = now;
                if (now < start + 1600) requestAnimationFrame(tick);
                else resolve();
              };
              requestAnimationFrame(tick);
            });
            values.shift();
            return values;
          });
          passes.push(pace(deltas));
        }

        console.log(
          `idle pacing (${target.path}, ${view.label}): ${passes.map((pass) => JSON.stringify(pass)).join("\n  ")}`,
        );

        const best = passes.reduce((a, b) =>
          b.p95 < a.p95 || (b.p95 === a.p95 && b.max < a.max) ? b : a,
        );

        // A page whose frame clock stopped would look perfectly smooth.
        expect(
          best.frames,
          `requestAnimationFrame stopped ticking on the ${target.name} at ${view.label} size, so the sample is meaningless`,
        ).toBeGreaterThan(30);
        expect(
          best.p95,
          `idle p95 frame interval ${best.p95} ms exceeds the ${BUDGET.p95} ms budget at ${view.label} size (${JSON.stringify(best)})`,
        ).toBeLessThanOrEqual(BUDGET.p95);
        expect(
          best.max,
          `idle slowest frame ${best.max} ms exceeds the ${BUDGET.max} ms budget at ${view.label} size (${JSON.stringify(best)})`,
        ).toBeLessThanOrEqual(BUDGET.max);
      });
    }
  });
}
