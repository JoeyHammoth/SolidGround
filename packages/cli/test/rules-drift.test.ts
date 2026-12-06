import { describe, expect, it } from "vitest";
import {
  RULES_ISSUE_TITLE,
  diffSurfaces,
  rulesIssueBody,
  syncRulesIssue,
} from "../src/rules-drift.js";

const BEFORE = {
  versions: { "solid-js": "2.0.4" },
  exports: { "solid-js": ["For", "Show", "merge"] },
};

function harness(openIssues = "") {
  const calls: string[][] = [];
  return {
    calls,
    run(args: string[]) {
      calls.push(args);
      return args[1] === "list" ? openIssues : "";
    },
  };
}

describe("diffSurfaces", () => {
  it("names added and removed exports, not the whole list", () => {
    const changes = diffSurfaces(BEFORE, {
      versions: { "solid-js": "2.1.0" },
      exports: { "solid-js": ["For", "Show", "merge", "createAsync"] },
    });
    expect(changes).toEqual([
      {
        package: "solid-js",
        before: "2.0.4",
        after: "2.1.0",
        added: ["createAsync"],
        removed: [],
      },
    ]);
  });

  it("reports a version-only release and a removed package", () => {
    const changes = diffSurfaces(BEFORE, {
      versions: { "solid-js": "2.0.5" },
      exports: {},
    });
    expect(changes).toHaveLength(1);
    expect(changes[0]?.added).toEqual([]);
    expect(changes[0]?.removed).toEqual(["For", "Show", "merge"]);
  });

  it("says nothing when the surface and versions match", () => {
    expect(diffSurfaces(BEFORE, structuredClone(BEFORE))).toEqual([]);
  });
});

describe("rules issue", () => {
  it("puts the diff and the regeneration command in the body", () => {
    const body = rulesIssueBody(
      diffSurfaces(BEFORE, {
        versions: { "solid-js": "2.1.0" },
        exports: { "solid-js": ["For", "merge"] },
      }),
    );
    expect(body).toContain("| `solid-js` | `2.0.4` | `2.1.0` | — | `Show` |");
    expect(body).toContain("rules/removed-apis.yml");
    expect(body).toContain("pnpm --filter @solid-ground/scanner surface");
    expect(RULES_ISSUE_TITLE).toContain("export surface");
  });

  it("opens one issue for a change and closes it when the surface matches", () => {
    const gh = harness();
    expect(
      syncRulesIssue({
        changes: [{ package: "solid-js", before: "2.0.4", after: "2.1.0", added: [], removed: [] }],
        run: gh.run,
      }),
    ).toBe("created");
    expect(gh.calls.at(-1)?.[0]).toBe("issue");
    expect(gh.calls.at(-1)?.[1]).toBe("create");

    const clean = harness("61\n");
    expect(syncRulesIssue({ changes: [], run: clean.run })).toBe("closed");
    expect(clean.calls.at(-1)).toEqual([
      "issue",
      "close",
      "61",
      "--comment",
      "The committed export surface matches the published packages again. Closing.",
    ]);
  });
});
