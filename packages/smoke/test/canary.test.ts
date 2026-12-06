import { describe, expect, it } from "vitest";
import type { SmokeResult } from "@solid-ground/schema";
import { buildCanary } from "../src/canary.js";

function result(overrides: Partial<SmokeResult> = {}): SmokeResult {
  return {
    schemaVersion: 1,
    name: "@example/lib",
    version: "2.0.0",
    solid: "2.1.0-next.1",
    channel: "next",
    smoke: { import: true, build: true, types: true },
    entry: "esm",
    durationMs: 1000,
    error: null,
    at: "2026-12-06T05:00:00.000Z",
    ...overrides,
  };
}

describe("buildCanary", () => {
  it("keeps only the next channel, the latest result per package", () => {
    const canary = buildCanary(
      [
        result({ name: "a", at: "2026-12-06T04:00:00.000Z", smoke: { import: false, build: false, types: false } }),
        result({ name: "a", at: "2026-12-06T05:00:00.000Z" }),
        result({ name: "b" }),
        result({ name: "stable-only", channel: "stable", solid: "2.0.4" }),
      ],
      { next: "2.1.0-next.1", now: new Date("2026-12-06T06:00:00.000Z") },
    );
    expect(canary.channel).toBe("next");
    expect(canary.solid).toBe("2.1.0-next.1");
    expect(canary.generatedAt).toBe("2026-12-06T06:00:00.000Z");
    expect(canary.results.map((cell) => cell.name)).toEqual(["a", "b"]);
    expect(canary.results[0]?.smoke.import).toBe(true);
  });

  it("is empty, not failed, when next has no results", () => {
    const canary = buildCanary([], { next: null });
    expect(canary.results).toEqual([]);
    expect(canary.solid).toBeNull();
  });
});
