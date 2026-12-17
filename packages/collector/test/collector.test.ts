import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { DatasetMeta, PackageRecord } from "@solid-ground/schema";
import { applyScan, buildDataset, buildIndex, writeDataset, type Dataset } from "../src/index.js";
import { createArchiveLookup } from "../src/github.js";
import { fileSlug } from "../src/npm.js";
import {
  detectSolidState,
  highestStable2,
  normalizeRepository,
  retainedVersions,
  toEvidence,
} from "../src/npm.js";

const packument = {
  name: "@example/lib",
  "dist-tags": { latest: "0.13.14", next: "2.0.0-alpha.5" },
  versions: {
    "0.13.14": {
      peerDependencies: { "solid-js": "^1.9.8" },
      types: "./index.d.ts",
    },
    "2.0.0-alpha.5": {
      peerDependencies: { "solid-js": "^2.0.0-0" },
    },
    "0.12.0": { peerDependencies: { "solid-js": "^1.8.0" } },
    "2.0.0-rc.1": { peerDependencies: { "solid-js": "^2.0.0-0" } },
  },
  time: {
    "0.13.14": "2026-10-01T00:00:00Z",
    "2.0.0-alpha.5": "2026-11-01T00:00:00Z",
    "0.12.0": "2025-01-01T00:00:00Z",
    "2.0.0-rc.1": "2026-11-10T00:00:00Z",
  },
  repository: { url: "git+https://github.com/example/lib.git" },
};

const entry = {
  name: "@example/lib",
  category: "ui-components",
  tracked: true,
  family: null,
  attestations: [],
};

describe("packument normalisation", () => {
  it("retains dist-tag targets and the newest stable of each major", () => {
    const versions = retainedVersions(packument);
    expect(versions).toContain("0.13.14");
    expect(versions).toContain("2.0.0-alpha.5");
    expect(versions).toContain("0.12.0");
  });

  it("normalises GitHub shorthand and https URLs", () => {
    expect(normalizeRepository("git+https://github.com/example/lib.git")).toBe(
      "https://github.com/example/lib",
    );
    expect(normalizeRepository("github:example/lib")).toBe("https://github.com/example/lib");
    expect(normalizeRepository("https://gitlab.com/example/lib")).toBe(
      "https://gitlab.com/example/lib",
    );
  });

  it("extracts declared Solid ranges per line", () => {
    const evidence = toEvidence(entry, packument, 1234);
    expect(evidence.dependsOnSolid).toBe(true);
    expect(evidence.shipsTypes).toBe(true);
    expect(evidence.downloadsWeekly).toBe(1234);
    expect(evidence.repository).toBe("https://github.com/example/lib");
    const next = evidence.lines.find((line) => line.version === "2.0.0-alpha.5");
    expect(next?.solidRange).toBe("^2.0.0-0");
    expect(next?.stability).toBe("prerelease");
    expect(next?.phase).toBe("alpha");
    expect(next?.tag).toBe("next");
  });

  it("marks a package without a Solid range as agnostic-eligible", () => {
    const evidence = toEvidence(
      { ...entry, name: "left-pad" },
      { "dist-tags": { latest: "1.0.0" }, versions: { "1.0.0": {} } },
      null,
    );
    expect(evidence.dependsOnSolid).toBe(false);
  });
});

describe("static scan enrichment", () => {
  it("applies a verdict only to the line that was scanned", () => {
    const lines = [
      { version: "2.0.4", clean: null },
      { version: "1.9.20", clean: null },
    ] as unknown as Parameters<typeof applyScan>[0];
    const scanned = applyScan(lines, { "2.0.4": true });
    expect(scanned[0]?.clean).toBe(true);
    expect(scanned[1]?.clean).toBeNull();
  });

  it("leaves every line untouched when nothing was scanned", () => {
    const lines = [{ version: "2.0.4", clean: false }] as unknown as Parameters<typeof applyScan>[0];
    expect(applyScan(lines, {})).toEqual(lines);
  });
});

describe("buildIndex", () => {
  it("carries every smoke evidence field into the index row", () => {
    const record = {
      name: "@example/lib",
      status: "ready",
      confidence: ["D", "B"],
      verified: true,
      solid2Version: "2.0.4",
      category: "state",
      family: null,
      downloadsWeekly: 1200,
      checkedAt: "2026-11-26T00:00:00Z",
      smokeAt: "2026-11-26T00:00:00Z",
      smokeTarget: null,
    } as PackageRecord;
    expect(buildIndex([record])[0]).toMatchObject({
      smokeAt: "2026-11-26T00:00:00Z",
      smokeTarget: null,
    });
  });

  it("writes null smoke fields for a record with no pass", () => {
    const record = {
      name: "@example/lib",
      status: "blocked",
      confidence: [],
      verified: false,
      solid2Version: null,
      category: "state",
      family: null,
      downloadsWeekly: null,
      checkedAt: "2026-11-26T00:00:00Z",
    } as unknown as PackageRecord;
    expect(buildIndex([record])[0]).toMatchObject({
      smokeAt: null,
      smokeTarget: null,
      isArchived: false,
    });
  });
});

describe("dataset events", () => {
  function record(overrides: Partial<PackageRecord> = {}): PackageRecord {
    return {
      name: "@example/lib",
      status: "ready",
      checkedAt: "2026-11-25T06:00:00Z",
      solid2Version: "2.0.1",
      attestations: [],
      ...overrides,
    } as PackageRecord;
  }

  function dataset(records: PackageRecord[], generatedAt: string): Dataset {
    return {
      records,
      index: [],
      meta: { generatedAt } as DatasetMeta,
      solid: { schemaVersion: 1 } as Dataset["solid"],
    };
  }

  function meta(overrides: Partial<DatasetMeta> = {}): DatasetMeta {
    return {
      schemaVersion: 1,
      generatedAt: "2026-11-25T06:00:00Z",
      lastSuccessfulCollect: "2026-11-25T06:00:00Z",
      lastSuccessfulVerify: null,
      solid: { stable2: "2.0.3", next: null, observedAt: "2026-11-25T06:00:00Z" },
      counts: {
        ready: 0,
        prerelease: 0,
        "in-progress": 0,
        blocked: 0,
        unmaintained: 0,
        agnostic: 0,
        unknown: 0,
        total: 0,
      },
      versions: { rules: "2026.11.1", tool: "0.1.0", schema: 1 },
      coverage: { tracked: 0, curated: 0, candidates: 0 },
      anomaly: { held: false, reasons: [] },
      ...overrides,
    };
  }

  it("appends one event per change and nothing for an unchanged rerun", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "solid-ground-events-"));
    try {
      const previous = record({ status: "in-progress", checkedAt: "2026-11-24T06:00:00Z" });
      await mkdir(path.join(dir, "packages"), { recursive: true });
      await writeFile(
        path.join(dir, "packages", `${fileSlug(previous.name)}.json`),
        JSON.stringify(previous),
      );

      const next = record({ status: "ready", checkedAt: "2026-11-25T06:00:00Z" });
      const added = await writeDataset(dir, dataset([next], next.checkedAt));
      expect(added).toEqual([
        {
          schemaVersion: 1,
          name: "@example/lib",
          at: "2026-11-25T06:00:00Z",
          kind: "status",
          from: "in-progress",
          to: "ready",
        },
      ]);
      const first = await readFile(path.join(dir, "events.ndjson"), "utf8");
      expect(first.trim().split("\n")).toHaveLength(1);

      const rerun = record({ status: "ready", checkedAt: "2026-11-26T06:00:00Z" });
      expect(await writeDataset(dir, dataset([rerun], rerun.checkedAt))).toEqual([]);
      expect(await readFile(path.join(dir, "events.ndjson"), "utf8")).toBe(first);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("appends dataset events from the published meta.json", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "solid-ground-meta-"));
    try {
      await writeFile(
        path.join(dir, "meta.json"),
        JSON.stringify(
          meta({
            generatedAt: "2026-11-24T06:00:00Z",
            solid: { stable2: "2.0.3", next: null, observedAt: "2026-11-24T06:00:00Z" },
            versions: { rules: "2026.10.1", tool: "0.1.0", schema: 1 },
          }),
        ),
      );

      const nextMeta = meta({
        generatedAt: "2026-11-25T06:00:00Z",
        solid: { stable2: "2.0.4", next: null, observedAt: "2026-11-25T06:00:00Z" },
      });
      const added = await writeDataset(dir, {
        records: [],
        index: [],
        meta: nextMeta,
        solid: { schemaVersion: 1 } as Dataset["solid"],
      });
      expect(added).toEqual([
        {
          schemaVersion: 1,
          name: "solid-js",
          at: "2026-11-25T06:00:00Z",
          kind: "solid",
          from: "2.0.3",
          to: "2.0.4",
        },
        {
          schemaVersion: 1,
          name: "rules",
          at: "2026-11-25T06:00:00Z",
          kind: "rules",
          from: "2026.10.1",
          to: "2026.11.1",
        },
      ]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("collecting over a published edition", () => {
  const policy = {
    version: "2026.11.1",
    unmaintainedAfterMonths: 18,
    staleness: { metadataHours: 48, staticScanDays: 7, smokeDays: 21, attestationDays: 90 },
  };
  const readyPackument = {
    name: "@example/lib",
    "dist-tags": { latest: "2.0.0" },
    versions: { "2.0.0": { peerDependencies: { "solid-js": "^2.0.0" }, types: "./index.d.ts" } },
    time: { "2.0.0": "2026-11-01T00:00:00Z" },
    repository: { url: "git+https://github.com/example/lib.git" },
  };
  const fetchImpl = async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith("https://api.npmjs.org/")) {
      return new Response(JSON.stringify({ downloads: 100 }), { status: 200 });
    }
    return new Response(JSON.stringify(readyPackument), { status: 200 });
  };
  const solid = { stable2: "2.0.5", next: null, observedAt: "2026-12-13T00:00:00Z" };

  async function publishedEdition() {
    const first = await buildDataset({
      entries: [entry],
      policy,
      solid,
      now: new Date("2026-12-13T00:00:00Z"),
      fetchImpl,
    });
    const previous = first.records[0] as PackageRecord;
    previous.smoke = { import: true, build: true, types: true };
    previous.verified = true;
    previous.confidence = ["D", "S", "B", "T"];
    previous.smokeAt = "2026-12-13T00:00:00Z";
    previous.smokeTarget = null;
    return {
      previous,
      previousRecords: new Map([[previous.name, previous]]),
      previousMeta: { ...first.meta, lastSuccessfulVerify: "2026-12-13T00:00:00Z" },
    };
  }

  it("keeps a fresh smoke pass and lastSuccessfulVerify across a collect", async () => {
    const { previous, previousRecords, previousMeta } = await publishedEdition();
    const next = await buildDataset({
      entries: [entry],
      policy,
      solid,
      now: new Date("2026-12-13T12:00:00Z"),
      fetchImpl,
      previousRecords,
      previousMeta,
    });
    expect(previous.verified).toBe(true);
    expect(next.records[0]?.verified).toBe(true);
    expect(next.records[0]?.smoke).toEqual({ import: true, build: true, types: true });
    expect(next.records[0]?.smokeAt).toBe("2026-12-13T00:00:00Z");
    expect(next.records[0]?.confidence).toContain("B");
    expect(next.index[0]?.verified).toBe(true);
    expect(next.meta.lastSuccessfulVerify).toBe("2026-12-13T00:00:00Z");
  });

  it("drops the pass once Solid moves to another release", async () => {
    const { previousRecords, previousMeta } = await publishedEdition();
    const next = await buildDataset({
      entries: [entry],
      policy,
      solid: { ...solid, stable2: "2.0.6", observedAt: "2026-12-14T00:00:00Z" },
      now: new Date("2026-12-14T00:00:00Z"),
      fetchImpl,
      previousRecords,
      previousMeta,
    });
    expect(next.records[0]?.verified).toBe(false);
    expect(next.records[0]?.smoke).toEqual({ import: null, build: null, types: null });
    expect(next.records[0]?.smokeAt).toBeNull();
  });
});

describe("Solid state detection", () => {
  it("finds the highest stable 2.x version regardless of tags", () => {
    expect(
      highestStable2({
        "dist-tags": { latest: "2.0.3" },
        versions: { "2.0.3": {}, "2.1.0-next.4": {}, "1.9.20": {} },
      }),
    ).toBe("2.0.3");
  });

  it("throws when Solid 2 is not published yet", () => {
    expect(() => detectSolidState({ versions: { "1.9.20": {} } }, "2026-01-01")).toThrow();
  });
});

describe("repository archive signal", () => {
  it("marks an archived repository before the verdict is reached", async () => {
    // No line admits Solid 2, and the last release is recent, so only the
    // archive flag can explain an `unmaintained` verdict.
    const archivedPackument = {
      name: "@example/lib",
      "dist-tags": { latest: "0.13.14" },
      versions: { "0.13.14": { peerDependencies: { "solid-js": "^1.9.8" } } },
      time: { "0.13.14": "2026-10-01T00:00:00Z" },
      repository: { url: "git+https://github.com/example/lib.git" },
    };
    const fetchImpl = async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://api.github.com/")) {
        return new Response(JSON.stringify({ archived: true }), { status: 200 });
      }
      if (url.startsWith("https://api.npmjs.org/")) {
        return new Response(JSON.stringify({ downloads: 900 }), { status: 200 });
      }
      return new Response(JSON.stringify(archivedPackument), { status: 200 });
    };

    const dataset = await buildDataset({
      entries: [entry],
      policy: {
        version: "2026.11.1",
        unmaintainedAfterMonths: 18,
        staleness: { metadataHours: 48, staticScanDays: 7, smokeDays: 21, attestationDays: 90 },
      },
      solid: { stable2: "2.0.5", next: null, observedAt: "2026-12-13T00:00:00Z" },
      now: new Date("2026-12-13T00:00:00Z"),
      fetchImpl,
      repoArchived: createArchiveLookup({ token: "t", fetchImpl }),
    });

    const record = dataset.records[0];
    expect(record?.upstream.isArchived).toBe(true);
    expect(record?.status).toBe("unmaintained");
    expect(record?.reasons).toContain("The upstream repository is archived.");
  });
});
