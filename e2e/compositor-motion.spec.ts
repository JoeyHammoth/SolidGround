import { expect, test } from "@playwright/test";

/**
 * An infinite animation must only animate properties the compositor owns.
 *
 * `opacity`, `translate`, `rotate`, `scale`, `transform` and `filter` can be
 * composited, so a never-ending one should cost the main thread nothing. That
 * is a property of the animation, not a guarantee the browser composites it:
 * the live dot's pulse passes this guard and still traces one style
 * recalculation per frame. Animating
 * anything else forever — a `box-shadow` spread, a background position — makes
 * the browser repaint that element on every frame, which is exactly what the
 * live dot's pulse used to do: ~90 extra paint events per 1.5 s at rest on the
 * landing page. The keyframes are read from CSSOM rather than parsed from the
 * source file, so the assertion follows what the browser actually resolved.
 */
const COMPOSITOR_PROPERTIES = new Set([
  "opacity",
  "transform",
  "translate",
  "rotate",
  "scale",
  "filter",
]);

type MotionReport = {
  infinite: string[];
  keyframes: Record<string, string[]>;
  liveDot: { animationName: string; iterationCount: string } | null;
};

test("every infinite animation only animates compositor properties", async ({ page }) => {
  await page.goto("/");

  const report = await page.evaluate<MotionReport>(() => {
    const keyframes: Record<string, string[]> = {};
    const infinite = new Set<string>();

    const visit = (rule: CSSRule) => {
      const candidate = rule as CSSRule & {
        cssRules?: CSSRuleList;
        style?: CSSStyleDeclaration;
        name?: string;
      };

      if (candidate.constructor.name === "CSSKeyframesRule") {
        const properties: string[] = [];
        for (const frame of Array.from(candidate.cssRules ?? [])) {
          const style = (frame as CSSKeyframeRule).style;
          if (!style) continue;
          for (const property of Array.from(style)) {
            if (!properties.includes(property)) properties.push(property);
          }
        }
        if (candidate.name) keyframes[candidate.name] = properties;
        return;
      }

      if (candidate.style) {
        const count =
          candidate.style.getPropertyValue("animation-iteration-count") ||
          candidate.style.getPropertyValue("animation");
        if (count.includes("infinite")) {
          const names = candidate.style.getPropertyValue("animation-name");
          if (names) {
            for (const name of names.split(",")) {
              const trimmed = name.trim();
              if (trimmed && trimmed !== "none") infinite.add(trimmed);
            }
          }
        }
      }

      for (const child of Array.from(candidate.cssRules ?? [])) visit(child);
    };

    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) visit(rule);
    }

    const dot = document.querySelector(".pill.live");
    const dotStyle = dot ? getComputedStyle(dot, "::before") : null;

    return {
      infinite: [...infinite].sort(),
      keyframes,
      liveDot: dotStyle
        ? { animationName: dotStyle.animationName, iterationCount: dotStyle.animationIterationCount }
        : null,
    };
  });

  // The scan has to see the live dot, or a clean result would mean nothing.
  expect(report.liveDot).not.toBeNull();
  expect(report.liveDot?.iterationCount).toBe("infinite");
  const dotAnimation = report.liveDot?.animationName ?? "";
  expect(report.infinite).toContain(dotAnimation);

  const offenders: string[] = [];
  for (const name of report.infinite) {
    const properties = report.keyframes[name];
    // A name with no keyframes rule resolves to `none` or to an animation the
    // browser ignores; there is nothing to repaint, so it cannot regress.
    if (!properties) continue;
    for (const property of properties) {
      if (!COMPOSITOR_PROPERTIES.has(property)) offenders.push(`${name} animates ${property}`);
    }
  }
  expect(offenders).toEqual([]);
});
