import { expect, test } from "@playwright/test";

/**
 * The site is static and every value is server-rendered, so removing
 * JavaScript must not remove content or leave a placeholder number behind.
 * The filters and the "check my app" tool stop working without JS; the pages
 * themselves must not.
 */
test.use({ javaScriptEnabled: false });

test.describe("without JavaScript", () => {
  test("the landing page keeps its headline, stats and directory link", async ({ page }) => {
    await page.goto("/");

    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toBeVisible();
    await expect(heading).toContainText("libraries are on");

    // Every stat is a rendered number, never an animated placeholder.
    const stats = page.locator(".stat");
    const count = await stats.count();
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      await expect(stats.nth(index)).toHaveText(/^\d+$/);
    }

    await expect(page.locator('a[href$="/packages/"]').first()).toBeVisible();
  });

  test("the packages page keeps the full directory and its filters", async ({ page }) => {
    await page.goto("/packages/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tracked packages");

    const cards = page.locator("[data-package]");
    expect(await cards.count()).toBeGreaterThan(100);
    await expect(cards.first()).toBeVisible();

    // The controls are present but inert; that is the documented degradation.
    await expect(page.locator("#search")).toBeVisible();
    await expect(page.locator("#status")).toBeVisible();
    await expect(page.locator("#category")).toBeVisible();
  });

  test("the health page keeps the control log", async ({ page }) => {
    await page.goto("/health/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Health");
    await expect(page.getByRole("heading", { name: "Smoke controls" })).toBeVisible();
    // The fixture may carry recorded control days or not; either state is
    // server-rendered, so the section must never be empty without JS.
    const days = page.locator(".gate-day");
    if ((await days.count()) > 0) {
      await expect(days.first()).toBeVisible();
    } else {
      await expect(page.getByText("No control runs recorded yet")).toBeVisible();
    }
  });

  test("the check page keeps its form and explanation", async ({ page }) => {
    await page.goto("/check/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check my app");
    await expect(page.locator("#manifest")).toBeVisible();
    await expect(page.getByRole("button", { name: "Check dependencies" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "How it decides" })).toBeVisible();
  });
});
