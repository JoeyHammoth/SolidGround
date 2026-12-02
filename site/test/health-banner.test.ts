import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The stale-record banner only exists after Astro has rendered `/health/`, so
 * this is the one test that builds the site. A dataset whose recorded API check
 * is three days old must publish the warning, not just carry the helper that
 * decides it: a test over the helper alone would pass while the page silently
 * stopped rendering it.
 */

describe("the health page built from a stale-record dataset", () => {
  let dir: string;
  let health: string;
  let home: string;

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "sg-stale-health-"));
    const dataset = path.join(dir, "dataset");
    cpSync(path.resolve("fixtures/dataset"), dataset, { recursive: true });
    const checkedAt = new Date(Date.now() - 3 * 86_400_000).toISOString();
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
});
