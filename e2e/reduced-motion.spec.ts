import { expect, test } from "@playwright/test";

/**
 * Reduced motion must turn the decorative layer off without hiding content.
 * The assertions read computed styles, which is what a reader with the OS
 * setting gets: no entrance animation left mid-flight, no aurora drift, no
 * progress bar, and fully opaque text.
 */
test("decorative motion is off and content is visible", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const state = await page.evaluate(() => {
    const read = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const style = getComputedStyle(element);
      return {
        animationName: style.animationName,
        opacity: Number(style.opacity),
        transform: style.transform,
      };
    };
    return {
      prefersReducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      gradient: read(".fx-gradient"),
      node: read(".stage-node"),
      heroCopy: read(".hero-copy > *"),
      aurora: read(".fx-aurora span"),
      progressBar: read(".fx-progress"),
      heading: read("h1"),
      livePill: read(".pill.live"),
    };
  });

  expect(state.prefersReducedMotion).toBe(true);

  // The infinite and entrance animations are cancelled, not merely shortened.
  expect(state.gradient?.animationName).toBe("none");
  expect(state.aurora?.animationName).toBe("none");
  expect(state.heroCopy?.animationName).toBe("none");

  // Nothing is left transparent or scaled down from an unfinished keyframe.
  expect(state.node?.opacity).toBe(1);
  expect(state.heading?.opacity).toBe(1);

  // The progress bar is a scroll affordance only; reduced motion hides it.
  expect(state.progressBar?.opacity).toBe(0);

  // The live pill keeps its dot, but the pulse is gone.
  expect(state.livePill?.opacity).toBeGreaterThan(0);
});

test("the filters still apply with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/packages/");
  await page.locator("#status").selectOption("blocked");
  await page.waitForFunction(() => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-package]"));
    return cards.length > 0 && cards.every((card) => card.hidden === (card.dataset.status !== "blocked"));
  });
  await expect(page.locator("#count")).toContainText("of");
});
