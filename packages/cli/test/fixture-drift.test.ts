import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  compareEditions,
  describeDrift,
  fixtureDriftBody,
  hasDrift,
  readEdition,
  type Edition,
} from "../src/fixture-drift.js";

const CLI = "packages/cli/src/fixture-drift.ts";

function edition(overrides: Partial<Edition> = {}): Edition {
  return {
    rows: [
      { name: "@example/a", status: "ready", verified: false },
      { name: "@example/b", status: "blocked", verified: false },
    ],
    counts: { ready: 1, blocked: 1, total: 2 },
    ...overrides,
  };
}

describe("compareEditions", () => {
  it("reports no drift when the rows and counts agree", () => {
    const drift = compareEditions(edition(), edition());
    expect(hasDrift(drift)).toBe(false);
    expect(describeDrift(drift)).toEqual([]);
  });

  it("reports a status change and the count it moves", () => {
    const published = edition({
      rows: [
        { name: "@example/a", status: "ready", verified: true },
        { name: "@example/b", status: "ready", verified: false },
      ],
      counts: { ready: 2, blocked: 0, total: 2 },
    });
    const drift = compareEditions(edition(), published);
    expect(drift.status).toEqual([
      { name: "@example/b", fixture: "blocked", published: "ready" },
    ]);
    expect(drift.verified).toEqual([
      { name: "@example/a", fixture: false, published: true },
    ]);
    expect(drift.counts).toEqual([
      { name: "blocked", fixture: 1, published: 0 },
      { name: "ready", fixture: 1, published: 2 },
    ]);
    const lines = describeDrift(drift);
    expect(lines).toContain('@example/b: fixture "blocked", published "ready"');
    expect(lines).toContain("count ready: fixture 1, published 2");
  });

  it("reports records that exist on only one side", () => {
    const drift = compareEditions(
      edition({
        rows: [{ name: "@example/a", status: "ready", verified: false }],
        counts: { ready: 1, total: 1 },
      }),
      edition(),
    );
    expect(drift.missingFromFixture).toEqual(["@example/b"]);
    expect(drift.missingFromPublished).toEqual([]);
  });

  it("builds a deterministic body from the sorted drift", () => {
    const published = edition({
      rows: [
        { name: "@example/a", status: "blocked", verified: false },
        { name: "@example/b", status: "ready", verified: false },
      ],
    });
    const drift = compareEditions(edition(), published);
    const body = fixtureDriftBody(drift);
    expect(body).toContain('@example/a: fixture "ready", published "blocked"');
    expect(body).toBe(fixtureDriftBody(drift));
    expect(body).toContain("pnpm fixtures:drift");
  });
});

describe("fixtures:drift CLI", () => {
  function writeEdition(dir: string, value: Edition): void {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.json"), JSON.stringify(value.rows));
    writeFileSync(join(dir, "meta.json"), JSON.stringify({ counts: value.counts }));
  }

  function run(fixture: Edition, published: Edition, args: string[] = []) {
    const dir = mkdtempSync(join(tmpdir(), "sg-fixture-drift-"));
    writeEdition(join(dir, "fixtures"), fixture);
    writeEdition(join(dir, "data"), published);
    return spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        CLI,
        "--fixtures",
        join(dir, "fixtures"),
        "--data",
        join(dir, "data"),
        ...args,
      ],
      { encoding: "utf8" },
    );
  }

  it("succeeds and reads both editions when they agree", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sg-fixture-read-"));
    writeEdition(dir, edition());
    const parsed = await readEdition(dir);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.counts.ready).toBe(1);
  });

  it("exits 1 under --check when the fixture drifts", () => {
    const result = run(
      edition(),
      edition({
        rows: [
          { name: "@example/a", status: "ready", verified: false },
          { name: "@example/b", status: "ready", verified: false },
        ],
      }),
      ["--check"],
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("fixture drift");
  });

  it("exits 0 under --check when the editions match", () => {
    const result = run(edition(), edition(), ["--check"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("fixture matches");
  });
});
