import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  KNOWN_MISSING_CHECKED_AT,
  KNOWN_MISSING_REPOSITORIES,
  repositoryLink,
} from "../src/lib/repository.js";
import { records } from "../src/lib/data.js";

describe("repository links", () => {
  it("treats every audited 404 as missing, whatever the URL form", () => {
    for (const repository of KNOWN_MISSING_REPOSITORIES) {
      expect(repositoryLink(`https://github.com/${repository.slice("https://github.com/".length)}`)).toEqual(
        { kind: "missing", href: `https://github.com/${repository.slice("https://github.com/".length)}` },
      );
    }
    expect(repositoryLink("https://github.com/pureliani/solid-query/")).toEqual({
      kind: "missing",
      href: "https://github.com/pureliani/solid-query/",
    });
    expect(repositoryLink("https://github.com/Vexcited/solid-hcaptcha.git")).toEqual({
      kind: "missing",
      href: "https://github.com/Vexcited/solid-hcaptcha.git",
    });
  });

  it("comes from a dated, generated list of GitHub URLs", () => {
    expect(KNOWN_MISSING_CHECKED_AT).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(KNOWN_MISSING_REPOSITORIES.size).toBeGreaterThan(0);
    for (const repository of KNOWN_MISSING_REPOSITORIES) {
      expect(repository).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+$/);
    }
  });

  it("leaves a live repository as a link and a missing URL as nothing", () => {
    expect(repositoryLink("https://github.com/solidjs/solid")).toEqual({
      kind: "link",
      href: "https://github.com/solidjs/solid",
    });
    expect(repositoryLink(null)).toEqual({ kind: "none" });
    expect(repositoryLink(undefined)).toEqual({ kind: "none" });
  });

  it("covers every record the audit reports as missing", () => {
    const affected = records.filter((record) => {
      const target = repositoryLink(record.repository);
      return target.kind === "missing";
    });
    expect(affected.map((record) => record.name)).toEqual([
      "@gapu/solid-query",
      "@wundergraph/solid-query",
      "solid-hcaptcha",
    ]);
  });
});

describe("package pages", () => {
  // The pages are Astro components and the suite has no renderer, so the guard
  // is on the source: a repository URL must go through the helper, never into
  // an anchor that the audit already knows is dead.
  const pages = ["../src/pages/packages/[slug].astro", "../src/pages/needs-help.astro"];

  for (const page of pages) {
    it(`${page} does not link record.repository directly`, () => {
      const source = readFileSync(new URL(page, import.meta.url), "utf8");
      expect(source).toContain("repositoryLink");
      expect(source).not.toContain("href={record.repository}");
    });
  }
});
