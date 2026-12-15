import { describe, expect, it } from "vitest";
import {
  CATALOG_SOURCE,
  catalogCounts,
  catalogProblems,
  type CatalogDisposition,
  type CatalogEntry,
  type CoverageCatalog,
  type RegistryPackage,
} from "../src/index.js";

function entry(overrides: Partial<CatalogEntry> = {}): CatalogEntry {
  return {
    title: "example",
    url: "https://example.com/example",
    pageCategories: ["UI"],
    npm: ["example"],
    disposition: "candidate",
    ...overrides,
  };
}

function catalog(
  entries: CatalogEntry[],
  counts: Partial<Record<CatalogDisposition, number>> = catalogCounts(entries),
): CoverageCatalog {
  return {
    version: "2026.12.1",
    source: CATALOG_SOURCE,
    retrievedAt: "2026-12-11",
    projects: entries.length,
    counts,
    entries,
  };
}

const registry: RegistryPackage[] = [{ name: "tracked-lib", family: null }];

describe("catalogProblems", () => {
  it("accepts a complete, reconciled catalog", () => {
    const value = catalog([
      entry({
        title: "tracked-lib",
        url: "https://example.com/tracked",
        npm: ["tracked-lib"],
        disposition: "tracked",
      }),
      entry({ title: "new-lib", url: "https://example.com/new", npm: ["new-lib"] }),
    ]);
    expect(catalogProblems(value, registry)).toEqual([]);
  });

  it("rejects a candidate that is already tracked", () => {
    const value = catalog([entry({ title: "tracked-lib", npm: ["tracked-lib"] })]);
    expect(catalogProblems(value, registry).join(" ")).toContain("already tracked");
  });

  it("rejects a tracked entry with no registry file", () => {
    const value = catalog([entry({ title: "missing", npm: ["missing"], disposition: "tracked" })]);
    expect(catalogProblems(value, registry).join(" ")).toContain("has no registry file");
  });

  it("rejects a registry package missing from the catalog", () => {
    const value = catalog([entry()]);
    expect(catalogProblems(value, registry).join(" ")).toContain("not in the catalog");
  });

  it("accepts the documented unlisted allowlist", () => {
    const value = catalog([entry()]);
    expect(
      catalogProblems(value, [{ name: "@astrojs/solid-js", family: null }]),
    ).toEqual([]);
  });

  it("accepts the npm-only TanStack adapters", () => {
    const value = catalog([entry()]);
    const registry: RegistryPackage[] = [
      "@tanstack/solid-db",
      "@tanstack/solid-form",
      "@tanstack/solid-router",
      "@tanstack/solid-start",
    ].map((name) => ({ name, family: null }));
    expect(catalogProblems(value, registry)).toEqual([]);
  });

  it("covers a family through one catalog entry", () => {
    const value = catalog([
      entry({ title: "primitives", npm: [], family: "solid-primitives", disposition: "tracked" }),
    ]);
    expect(
      catalogProblems(value, [{ name: "@solid-primitives/utils", family: "solid-primitives" }]),
    ).toEqual([]);
  });

  it("requires a reason for a catalog-only project", () => {
    const value = catalog([entry({ npm: [], disposition: "catalog-only", family: "x" })]);
    expect(catalogProblems(value, []).join(" ")).toContain("catalog-only needs a reason");
  });

  it("rejects counts that disagree with the entries", () => {
    const value = catalog([entry()], { candidate: 2 });
    expect(catalogProblems(value, []).join(" ")).toContain("counts.candidate");
  });

  it("accepts an https link override and rejects a non-https one", () => {
    expect(
      catalogProblems(catalog([entry({ link: "https://www.npmjs.com/package/example" })]), []),
    ).toEqual([]);
    expect(
      catalogProblems(catalog([entry({ link: "http://example.com" })]), []).join(" "),
    ).toContain("link must be an https URL");
  });

  it("rejects duplicate urls and npm names", () => {
    const value = catalog([entry(), entry({ title: "another" })]);
    expect(catalogProblems(value, []).join(" ")).toContain("duplicate url");
    expect(catalogProblems(value, []).join(" ")).toContain("duplicate npm package");
  });

  it("requires a valid replacement for a superseded name", () => {
    const value = catalog([
      entry({ title: "old", npm: ["old"], disposition: "superseded" }),
    ]);
    expect(catalogProblems(value, []).join(" ")).toContain("needs a replacement");
  });
});
