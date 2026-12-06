import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * The drift check is only useful if the workflow actually rebuilds the surface,
 * compares it, and leaves the nudge conditional. Read the workflow as written.
 */
const workflow = parse(
  readFileSync(new URL("../../../.github/workflows/rules-drift.yml", import.meta.url), "utf8"),
) as {
  permissions?: Record<string, string>;
  jobs: Record<
    string,
    {
      permissions?: Record<string, string>;
      steps?: Array<{ id?: string; name?: string; run?: string; if?: string; env?: Record<string, string> }>;
    }
  >;
};

function step(name: string) {
  const found = workflow.jobs["surface"]?.steps?.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`rules drift has no step named ${name}`);
  return found;
}

describe("rules drift workflow", () => {
  it("rebuilds into a temporary path instead of rewriting the rules", () => {
    const run = step("Rebuild the published Solid 2 surface").run ?? "";
    expect(run).toContain("build-surface.ts");
    expect(run).toContain('--out "$RUNNER_TEMP/surface.json"');
  });

  it("compares the observed surface and records the issue outcome", () => {
    const run = step("Compare with the committed surface").run ?? "";
    expect(run).toContain("pnpm run rules:drift");
    expect(run).toContain('--observed "$RUNNER_TEMP/surface.json"');
    expect(run).toContain("--github-output");
    expect(workflow.permissions?.["issues"]).toBe("write");
  });

  it("goes red only for a change the issue had not recorded", () => {
    const nudge = step("Fail only when the change is new to the issue");
    expect(nudge.if).toContain("steps.drift.outputs.outcome");
    expect(nudge.if).toContain("'created'");
    expect(nudge.if).toContain("'commented'");
    expect(nudge.run).toContain("exit 1");
  });
});
