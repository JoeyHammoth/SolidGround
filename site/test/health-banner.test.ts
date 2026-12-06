import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The stale-record banners only exist after Astro has rendered them, so this is
 * the one test that builds the site. A dataset whose recorded API check is
 * three days old must publish the warning, and a canary channel that old must
 * mark itself stale on `/health/` and on the package page — not just carry the
 * helpers that decide it. Two builds here would also race on the shared
 * `site/.astro` cache, so every rendered assertion belongs in this build.
 */

describe("the site built from a stale-record dataset", () => {
  let dir: string;
  let health: string;
  let home: string;
  let page: string;
  let needsHelp: string;

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "sg-stale-health-"));
    const dataset = path.join(dir, "dataset");
    cpSync(path.resolve("fixtures/dataset"), dataset, { recursive: true });
    const checkedAt = new Date(Date.now() - 3 * 86_400_000).toISOString();
    mkdirSync(path.join(dataset, "smoke"), { recursive: true });
    writeFileSync(
      path.join(dataset, "smoke", "canary.json"),
      JSON.stringify({
        schemaVersion: 1,
        channel: "next",
        generatedAt: checkedAt,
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
            at: checkedAt,
          },
        ],
      }),
    );
    writeFileSync(
      path.join(dataset, "api-check.json"),
      JSON.stringify({
        schemaVersion: 1,
        ok: true,
        checkedAt,
        base: "https://joeyhammoth.github.io/SolidGround",
        endpoints: 7,
        problems: [],
        fixture: { status: "behind", lastRun: checkedAt, refresh: "opened", issue: null },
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
    home = readFileSync(path.join(out, "index.html"), "utf8");
    page = readFileSync(path.join(out, "packages", "vite-plugin-solid", "index.html"), "utf8");
    needsHelp = readFileSync(path.join(out, "needs-help", "index.html"), "utf8");
  }, 180_000);

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("shows the record's age and warns that the recorder may have stopped", () => {
    expect(health).toContain("(3 days ago)");
    expect(health).toContain("older than 26 hours");
    expect(health).toContain("may have stopped recording");
  });

  it("names the same age in the header badge every page carries", () => {
    // The badge is a `title` on the gate pill; a reader on any page gets the
    // claim without visiting /health/, so the age has to reach the markup.
    const title = home.match(/class="pill gate[^"]*"[^>]*title="([^"]*)"/)?.[1];
    expect(title).toContain("API check passed");
    expect(title).toContain("(3 days ago)");
    expect(title).toContain("older than 26 hours");
  });

  it("warns on /health/ that the canary channel has stopped being rebuilt", () => {
    expect(health).toContain("1 of 1 cell(s)");
    expect(health).toContain("last rebuilt more than 48 hours ago");
    expect(health).toContain("next-channel results are stale");
  });

  it("shows the package's next cell and marks it stale", () => {
    expect(page).toContain("Next channel");
    expect(page).toContain("solid-js 2.1.0-next.1");
    expect(page).toContain("This canary cell is more than 48 hours old");
  });

  it("renders the needs-help view with the highest-download blocker first", () => {
    expect(needsHelp).toContain("Where the ecosystem needs help");
    expect(needsHelp).toContain("@tanstack/solid-virtual");
    expect(needsHelp).toContain("No attested claim yet");
    expect(needsHelp).toContain("Migration guide");
  });
});
