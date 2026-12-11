import { expect, test } from "@playwright/test";

/**
 * The catalog is scope, not evidence. The page must list every project and must
 * never render a compatibility status for a project it does not track.
 */
test.describe("ecosystem catalog", () => {
  test("lists the whole page without inventing statuses", async ({ page }) => {
    await page.goto("/ecosystem/");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Every project on the Solid page",
    );
    await expect(page.getByText("156 projects")).toBeVisible();

    // The page renders dispositions only; a status chip here would claim
    // evidence the catalog does not have.
    await expect(page.locator(".status")).toHaveCount(0);

    // One project per page card, including repeats across categories.
    const rows = page.locator("tbody tr");
    expect(await rows.count()).toBeGreaterThanOrEqual(156);

    // A catalog-only project shows its reason and no package page link.
    await expect(
      page.getByText("Playwright component-testing package; no solid-js dependency"),
    ).toBeVisible();
    // A project on the page twice (here under Plugins and Build Utilities)
    // repeats its row by design, so match the first one.
    await expect(page.getByText("lint plugin with no solid-js dependency").first()).toBeVisible();

    // A tracked package links to the record behind it.
    const tracked = page.getByRole("link", { name: "@solidjs/router" });
    await expect(tracked.first()).toHaveAttribute("href", /\/packages\/@solidjs__router\/$/);
  });
});
