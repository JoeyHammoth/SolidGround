import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The canary surface only exists after Astro has rendered it, so this builds the
 * site from a dataset whose channel is three days old. Both places a reader can
 * meet the advisory channel — `/health/` for the channel and the package page
 * for the cell — must say it is stale, not just carry the helper that decides.
 */
describe("the site built from a stale canary dataset", () => {
  let dir: string;
  let health: string;
  let page: string;

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "sg-stale-canary-"));
    const dataset = path.join(dir, "dataset");
    cpSync(path.resolve("fixtures/dataset"), dataset, { recursive: true });

    const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
    mkdirSync(path.join(dataset, "smoke"), { recursive: true });
    writeFileSync(
      path.join(dataset, "smoke", "canary.json"),
      JSON.stringify({
        schemaVersion: 1,
        channel: "next",
        generatedAt: at,
        solid: "2.1.0-next.1",
        results: [
          {
            schemaVersion: 1,
            name: "vite-plugin-solid",
            version: "2.11.6",
            solid: "2.1.0-next.1",
            channel: "next",
            smoke: { import: true, build: true, types: true },
            entry: "esm",
            durationMs: 1200,
            error: null,
            at,
          },
        ],
      }),
    );

    const out = path.join(dir, "dist");
    execFileSync(path.resolve("site/node_modules/.bin/astro"), ["build", "--outDir", out], {
      cwd: path.resolve("site"),
      env: { ...process.env, DATA_DIR: dataset },
      stdio: "pipe",
      timeout: 180_000,
    });
    health = readFileSync(path.join(out, "health", "index.html"), "utf8");
    page = readFileSync(path.join(out, "packages", "vite-plugin-solid", "index.html"), "utf8");
  }, 180_000);

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("warns on /health/ that the channel has stopped being rebuilt", () => {
    expect(health).toContain("1 of 1 cell(s)");
    expect(health).toContain("last rebuilt more than 48 hours ago");
    expect(health).toContain("next-channel results are stale");
  });

  it("shows the package's next cell and marks it stale", () => {
    expect(page).toContain("Next channel");
    expect(page).toContain("solid-js 2.1.0-next.1");
    expect(page).toContain("This canary cell is more than 48 hours old");
  });
});
