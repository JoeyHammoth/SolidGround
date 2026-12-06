import { describe, expect, it } from "vitest";
import { validateCanary } from "../src/index.js";

function cell(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    name: "@example/lib",
    version: "2.0.0",
    solid: "2.1.0-next.1",
    channel: "next",
    smoke: { import: true, build: true, types: null },
    entry: "esm",
    durationMs: 41230,
    error: null,
    at: "2026-12-06T05:00:00Z",
    ...overrides,
  };
}

function file(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    channel: "next",
    generatedAt: "2026-12-06T06:00:00Z",
    solid: "2.1.0-next.1",
    results: [cell()],
    ...overrides,
  };
}

describe("validateCanary", () => {
  it("accepts an empty channel before the first run", () => {
    expect(validateCanary(file({ generatedAt: null, solid: null, results: [] }))).toEqual([]);
  });

  it("reports a bad cell by index", () => {
    const broken = cell({ at: undefined });
    expect(validateCanary(file({ results: [cell(), broken] })).join(" ")).toContain("results[1]");
  });

  it("rejects a stable result in the canary file", () => {
    expect(validateCanary(file({ results: [cell({ channel: "stable" })] })).join(" ")).toContain(
      'channel must be "next"',
    );
  });

  it("requires the channel marker", () => {
    expect(validateCanary(file({ channel: "stable" })).join(" ")).toContain("channel");
  });
});
