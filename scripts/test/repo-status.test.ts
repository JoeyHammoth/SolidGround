import { describe, expect, it } from "vitest";
import type { RepoState } from "../../packages/collector/src/github.js";
import {
  knownMissingDrift,
  renderJson,
  renderMarkdown,
  summarize,
  type AuditedRepo,
} from "../repo-status.js";

const repos: AuditedRepo[] = [
  {
    owner: "andgate",
    repo: "solid-orbit",
    packages: [{ name: "solid-orbit", status: "unmaintained" }],
  },
  {
    owner: "acme",
    repo: "solid-widget",
    packages: [
      { name: "solid-widget", status: "ready" },
      { name: "@acme/solid-widget-core", status: "blocked" },
    ],
  },
  { owner: "pureliani", repo: "solid-query", packages: [{ name: "@gapu/solid-query", status: "ready" }] },
  { owner: "some", repo: "timeout", packages: [{ name: "solid-timeout", status: "ready" }] },
];

const states: RepoState[] = [
  { status: "ok", archived: true },
  { status: "ok", archived: true },
  { status: "missing" },
  { status: "unavailable", reason: "HTTP 429" },
];

describe("repository audit summary", () => {
  it("counts each outcome once per repository", () => {
    const audit = summarize(repos, states, "2026-12-14T00:00:00Z", 5);
    expect(audit.counts).toEqual({ live: 0, archived: 2, missing: 1, unavailable: 1 });
    expect(audit.repositories.map((entry) => entry.repo)).toEqual([
      "solid-widget",
      "solid-orbit",
      "solid-query",
      "timeout",
    ]);
    expect(audit.packages).toBe(5);
    expect(audit.checkedAt).toBe("2026-12-14T00:00:00Z");
  });

  it("flags an archived repository whose published package is still ready", () => {
    const audit = summarize(repos, states, "2026-12-14", 5);
    expect(audit.archivedReady).toEqual([
      { repository: "https://github.com/acme/solid-widget", packages: ["solid-widget"] },
    ]);
    expect(audit.repositories.find((entry) => entry.repo === "timeout")?.reason).toBe("HTTP 429");
  });

  it("renders the ready-behind-archived list, and says so when there is none", () => {
    const audit = summarize(repos, states, "2026-12-14", 5);
    const report = renderMarkdown(audit);
    expect(report).toContain("## Archived but still `ready`");
    expect(report).toContain("Archived repositories with a ready package: 1.");
    expect(report).toContain("| acme/solid-widget | `solid-widget` |");

    const calm = summarize(
      [repos[0] as AuditedRepo],
      [{ status: "ok", archived: true }],
      "2026-12-14",
      1,
    );
    expect(renderMarkdown(calm)).toContain("Archived repositories with a ready package: 0.");
  });

  it("emits the audit as JSON, with the known-missing drift when it was checked", () => {
    const audit = summarize(repos, states, "2026-12-14", 5);
    const body = JSON.parse(
      renderJson({
        dataset: "data",
        ...audit,
        knownMissing: {
          path: "known-missing.json",
          entries: 1,
          matches: false,
          added: ["https://github.com/pureliani/solid-query"],
          recovered: [],
        },
      }),
    ) as Record<string, unknown>;
    expect(body.dataset).toBe("data");
    expect(body.counts).toEqual({ live: 0, archived: 2, missing: 1, unavailable: 1 });
    expect(body.archivedReady).toEqual([
      { repository: "https://github.com/acme/solid-widget", packages: ["solid-widget"] },
    ]);
    expect((body.knownMissing as { matches: boolean }).matches).toBe(false);
    expect(setOfKeys(renderJson({ dataset: "data", ...audit }))).not.toContain("knownMissing");
  });
});

describe("known-missing drift", () => {
  it("matches on canonical GitHub paths", () => {
    expect(
      knownMissingDrift(
        ["https://github.com/Pureliani/solid-query"],
        ["https://github.com/pureliani/solid-query.git/"],
      ),
    ).toEqual({ added: [], recovered: [] });
  });

  it("names a new 404 and a repository that resolves again", () => {
    const stored = ["https://github.com/old/gone", "https://github.com/back/again"];
    const live = ["https://github.com/old/gone", "https://github.com/new/missing"];
    expect(knownMissingDrift(stored, live)).toEqual({
      added: ["https://github.com/new/missing"],
      recovered: ["https://github.com/back/again"],
    });
  });
});

function setOfKeys(json: string): string[] {
  return Object.keys(JSON.parse(json) as Record<string, unknown>);
}
