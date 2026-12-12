import { describe, expect, it } from "vitest";
import type { PackageRecord, SmokeResult, SolidState } from "@solid-ground/schema";
import {
  cellId,
  compareRotation,
  MAX_CELLS_PER_RUN,
  planBatch,
  shardOf,
} from "../src/index.js";

function record(overrides: Partial<PackageRecord> = {}): PackageRecord {
  return {
    name: "@example/lib",
    status: "ready",
    recommendedVersion: "2.0.4",
    solid2Version: "2.0.4",
    ...overrides,
  } as PackageRecord;
}

const SOLID: SolidState = {
  stable2: "2.0.4",
  next: null,
  observedAt: "2026-11-26T00:00:00Z",
};

function result(overrides: Partial<SmokeResult> = {}): SmokeResult {
  return {
    schemaVersion: 1,
    name: "@example/lib",
    version: "2.0.4",
    solid: "2.0.4",
    channel: "stable",
    smoke: { import: true, build: true, types: null },
    entry: "esm",
    durationMs: 1000,
    error: null,
    at: "2026-11-26T00:00:00Z",
    ...overrides,
  };
}

const NOW = new Date("2026-11-27T00:00:00Z");

describe("planBatch", () => {
  it("plans one stable cell per record, in name order", () => {
    const cells = planBatch({
      records: [record({ name: "b-pkg" }), record({ name: "a-pkg" })],
      solid: SOLID,
      now: NOW,
    });
    expect(cells).toEqual([
      { name: "a-pkg", version: "2.0.4", solid: "2.0.4", channel: "stable" },
      { name: "b-pkg", version: "2.0.4", solid: "2.0.4", channel: "stable" },
    ]);
  });

  it("adds the next channel only when Solid publishes a prerelease", () => {
    const withNext = planBatch({
      records: [record()],
      solid: { ...SOLID, next: "2.1.0-next.1" },
      now: NOW,
    });
    expect(withNext.map((cell) => cell.channel)).toEqual(["stable", "next"]);
    expect(withNext[1]?.solid).toBe("2.1.0-next.1");

    const withoutNext = planBatch({
      records: [record()],
      solid: SOLID,
      includeNext: false,
      now: NOW,
    });
    expect(withoutNext).toHaveLength(1);
  });

  it("does not plan a next tag that is behind the stable line", () => {
    const cells = planBatch({
      records: [record()],
      solid: { ...SOLID, next: "2.0.0-rc.23" },
      includeNext: true,
      now: NOW,
    });
    expect(cells.map((cell) => cell.channel)).toEqual(["stable"]);
  });

  it("skips records with no recommended version", () => {
    const cells = planBatch({
      records: [record({ recommendedVersion: null }), record({ name: "b-pkg" })],
      solid: SOLID,
      now: NOW,
    });
    expect(cells.map((cell) => cell.name)).toEqual(["b-pkg"]);
  });

  it("skips a cell with a fresh result and plans a stale one again", () => {
    const known = [result()];
    expect(planBatch({ records: [record()], solid: SOLID, known, now: NOW })).toEqual([]);

    const stale = planBatch({
      records: [record()],
      solid: SOLID,
      known,
      now: new Date("2026-12-10T00:00:00Z"),
    });
    expect(stale).toHaveLength(1);
  });

  it("ignores fresh results that name a different cell", () => {
    const cells = planBatch({
      records: [record()],
      solid: { ...SOLID, next: "2.1.0-next.1" },
      known: [result()],
      now: NOW,
    });
    expect(cells).toHaveLength(1);
    expect(cells[0]?.channel).toBe("next");
  });

  it("restricts a canary batch to the next channel", () => {
    const cells = planBatch({
      records: [record()],
      solid: { ...SOLID, next: "2.1.0-next.1" },
      includeNext: true,
      channel: "next",
      now: NOW,
    });
    expect(cells.map((cell) => cell.channel)).toEqual(["next"]);
  });

  it("replans everything under force", () => {
    const cells = planBatch({
      records: [record()],
      solid: SOLID,
      known: [result()],
      force: true,
      now: NOW,
    });
    expect(cells).toHaveLength(1);
  });

  it("stops at the cell cap so a batch rotates instead of growing", () => {
    const records = Array.from({ length: 5 }, (_, index) => record({ name: `pkg-${index}` }));
    const cells = planBatch({ records, solid: SOLID, maxCells: 3, now: NOW });
    expect(cells).toHaveLength(3);
    expect(cells.map(cellId)).toEqual(["pkg-0@2.0.4~2.0.4", "pkg-1@2.0.4~2.0.4", "pkg-2@2.0.4~2.0.4"]);
  });

  it("never plans more than GitHub's 256-job matrix limit", () => {
    const records = Array.from({ length: 300 }, (_, index) => record({ name: `pkg-${index}` }));
    expect(planBatch({ records, solid: SOLID, maxCells: 1000, now: NOW })).toHaveLength(
      MAX_CELLS_PER_RUN,
    );
    expect(MAX_CELLS_PER_RUN).toBe(256);
  });

  it("plans no cells when the cap is zero", () => {
    expect(planBatch({ records: [record()], solid: SOLID, maxCells: 0, now: NOW })).toEqual([]);
  });

  it("partitions records across shards without overlap", () => {
    const records = Array.from({ length: 40 }, (_, index) => record({ name: `pkg-${index}` }));
    const shards = [0, 1, 2, 3].map((index) =>
      planBatch({ records, solid: SOLID, shard: { index, count: 4 }, now: NOW }),
    );
    const names = shards.flat().map((cell) => cell.name);
    expect(names).toHaveLength(records.length);
    expect(new Set(names).size).toBe(records.length);
  });

  it("keeps a package in the same shard across runs", () => {
    const first = shardOf("@solidjs/router", 8);
    expect(shardOf("@solidjs/router", 8)).toBe(first);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(8);
  });

  it("rejects a shard that cannot exist", () => {
    expect(() =>
      planBatch({ records: [record()], solid: SOLID, shard: { index: 4, count: 4 }, now: NOW }),
    ).toThrow(/shard index/);
    expect(() => shardOf("pkg", 0)).toThrow(/positive integer/);
  });

  it("plans never-tested records first, then the longest wait", () => {
    const cells = planBatch({
      records: [
        record({ name: "tested-recently", downloadsWeekly: 90_000 }),
        record({ name: "never-tested", downloadsWeekly: 1 }),
        record({ name: "tested-long-ago", downloadsWeekly: 50 }),
      ],
      solid: SOLID,
      known: [
        result({ name: "tested-recently", at: "2026-11-26T00:00:00Z" }),
        result({ name: "tested-long-ago", at: "2026-11-20T00:00:00Z" }),
      ],
      staleAfterDays: 0,
      now: NOW,
    });
    expect(cells.map((cell) => cell.name)).toEqual([
      "never-tested",
      "tested-long-ago",
      "tested-recently",
    ]);
  });

  it("breaks a wait tie on weekly downloads and puts unknown downloads last", () => {
    const records = [
      record({ name: "small", downloadsWeekly: 10 }),
      record({ name: "unknown", downloadsWeekly: null }),
      record({ name: "large", downloadsWeekly: 40_000 }),
    ];
    const known = records.map((entry) =>
      result({ name: entry.name, at: "2026-11-25T00:00:00Z" }),
    );
    const cells = planBatch({ records, solid: SOLID, known, staleAfterDays: 0, now: NOW });
    expect(cells.map((cell) => cell.name)).toEqual(["large", "small", "unknown"]);
  });

  it("fills a capped batch from the rotation, not from the alphabet", () => {
    const cells = planBatch({
      records: [
        record({ name: "a-tested", downloadsWeekly: 5_000 }),
        record({ name: "b-never" }),
        record({ name: "c-never" }),
      ],
      solid: SOLID,
      known: [result({ name: "a-tested", at: "2026-11-26T00:00:00Z" })],
      staleAfterDays: 30,
      maxCells: 2,
      now: NOW,
    });
    expect(cells.map((cell) => cell.name)).toEqual(["b-never", "c-never"]);
  });
});

describe("compareRotation", () => {
  it("sorts never-tested first, then the oldest test, then downloads", () => {
    const entries = [
      { name: "fresh", downloadsWeekly: 1_000, lastTestedAt: "2026-11-26T00:00:00Z" },
      { name: "never", downloadsWeekly: null, lastTestedAt: null },
      { name: "old", downloadsWeekly: 10, lastTestedAt: "2026-11-01T00:00:00Z" },
    ];
    expect(entries.sort(compareRotation).map((entry) => entry.name)).toEqual([
      "never",
      "old",
      "fresh",
    ]);
  });

  it("treats an unparseable timestamp as the oldest test, so it is retested", () => {
    expect(
      compareRotation(
        { name: "bad", downloadsWeekly: 1, lastTestedAt: "not-a-date" },
        { name: "good", downloadsWeekly: 1, lastTestedAt: "2026-11-01T00:00:00Z" },
      ),
    ).toBeLessThan(0);
  });
});
