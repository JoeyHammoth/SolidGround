import { describe, expect, it } from "vitest";
import type { PackageRecord } from "@solid-ground/schema";
import { needsHelpRows } from "../src/lib/needs-help.js";

function record(
  name: string,
  status: PackageRecord["status"],
  downloadsWeekly: number,
): PackageRecord {
  return { name, status, downloadsWeekly } as PackageRecord;
}

describe("needsHelpRows", () => {
  it("keeps blocked and in-progress packages, highest downloads first", () => {
    const rows = needsHelpRows([
      record("ready", "ready", 9_000_000),
      record("blocked", "blocked", 1000),
      record("moving", "in-progress", 5000),
      record("prerelease", "prerelease", 7000),
      record("wontfix", "unmaintained", 8000),
    ]);
    expect(rows.map((row) => row.name)).toEqual(["moving", "blocked"]);
  });

  it("breaks a downloads tie by name, so the order is stable", () => {
    const rows = needsHelpRows([
      record("zeta", "blocked", 10),
      record("alpha", "blocked", 10),
      record("middle", "blocked", 10),
    ]);
    expect(rows.map((row) => row.name)).toEqual(["alpha", "middle", "zeta"]);
  });

  it("returns nothing when every package has a path to Solid 2", () => {
    expect(needsHelpRows([record("ready", "ready", 10)])).toEqual([]);
  });
});
