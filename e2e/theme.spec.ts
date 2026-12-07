import { expect, test, type Page } from "@playwright/test";

/**
 * Both themes are first-class. This checks the palette a reader actually gets
 * from `prefers-color-scheme`, and measures prose contrast against the page
 * background — the one WCAG rule axe cannot check without layout.
 */
type Rgb = { r: number; g: number; b: number };

function parseRgb(value: string): Rgb {
  const match = value.match(/rgba?\(([^)]+)\)/);
  const body = match?.[1];
  if (!body) throw new Error(`Unsupported colour: ${value}`);
  const [r = 0, g = 0, b = 0] = body
    .split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number);
  return { r, g, b };
}

function channel(value: number): number {
  const srgb = value / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function luminance(colour: Rgb): number {
  return 0.2126 * channel(colour.r) + 0.7152 * channel(colour.g) + 0.0722 * channel(colour.b);
}

function contrast(a: Rgb, b: Rgb): number {
  const first = luminance(a);
  const second = luminance(b);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

async function readPalette(page: Page) {
  return page.evaluate(() => {
    const colour = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`Missing ${selector}`);
      const style = getComputedStyle(element);
      return { color: style.color, background: style.backgroundColor };
    };
    return {
      body: colour("body"),
      lede: colour(".lede"),
      heading: colour("h1"),
    };
  });
}

test.describe("dark theme", () => {
  test.use({ colorScheme: "dark" });

  test("uses the navy palette and passes AA for prose", async ({ page }) => {
    await page.goto("/");
    const palette = await readPalette(page);

    expect(parseRgb(palette.body.background)).toEqual({ r: 7, g: 11, b: 22 });
    expect(parseRgb(palette.heading.color)).toEqual({ r: 232, g: 238, b: 252 });

    const background = parseRgb(palette.body.background);
    expect(contrast(parseRgb(palette.lede.color), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(parseRgb(palette.heading.color), background)).toBeGreaterThanOrEqual(4.5);
  });
});

test.describe("light theme", () => {
  test.use({ colorScheme: "light" });

  test("re-tunes the palette instead of inverting it, and passes AA", async ({ page }) => {
    await page.goto("/");
    const palette = await readPalette(page);

    expect(parseRgb(palette.body.background)).toEqual({ r: 247, g: 249, b: 255 });
    expect(parseRgb(palette.heading.color)).toEqual({ r: 12, g: 20, b: 40 });

    const background = parseRgb(palette.body.background);
    expect(contrast(parseRgb(palette.lede.color), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(parseRgb(palette.heading.color), background)).toBeGreaterThanOrEqual(4.5);
  });

  test("theme-colour meta matches the scheme", async ({ page }) => {
    await page.goto("/");
    const lightThemeColor = await page
      .locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')
      .getAttribute("content");
    expect(lightThemeColor).toBe("#f7f9ff");
  });
});
