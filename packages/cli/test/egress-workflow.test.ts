import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * Block mode is only safe if the allowlist is the one the trial proved. A
 * mismatch between these files is otherwise invisible until a scheduled cell
 * fails, so read all three as written.
 */
function workflow(path: string): {
  jobs: Record<
    string,
    {
      steps?: Array<{
        name?: string;
        run?: string;
        uses?: string;
        with?: Record<string, unknown>;
        env?: Record<string, string>;
      }>;
    }
  >;
} {
  return parse(readFileSync(new URL(`../../../.github/workflows/${path}`, import.meta.url), "utf8"));
}

function hardenSteps(file: string): Array<Record<string, unknown>> {
  const parsed = workflow(file);
  return Object.values(parsed.jobs)
    .flatMap((job) => job.steps ?? [])
    .filter((step) => step.uses?.startsWith("step-security/harden-runner"))
    .map((step) => step.with ?? {});
}

function endpoints(step: Record<string, unknown>): string[] {
  return String(step["allowed-endpoints"] ?? "")
    .split(/\s+/)
    .filter(Boolean);
}

describe("egress policy", () => {
  for (const file of ["verify.yml", "canary.yml", "harden-egress-trial.yml"]) {
    it(`${file} runs Harden-Runner in block mode with the shared list`, () => {
      const steps = hardenSteps(file);
      expect(steps.length).toBeGreaterThan(0);
      for (const step of steps) {
        expect(step["egress-policy"]).toBe("block");
        const allowed = endpoints(step);
        expect(allowed).toContain("registry.npmjs.org:443");
        expect(allowed).toContain("nodejs.org:443");
        expect(allowed).toContain("*.actions.githubusercontent.com:443");
        expect(allowed).toContain("*.blob.core.windows.net:443");
        expect(allowed).toContain("github.com:443");
      }
    });
  }

  it("the trial runs a real import/build/types cell from an env spec", () => {
    const cell = workflow("harden-egress-trial.yml").jobs["cell"];
    const step = (cell?.steps ?? []).find(
      (candidate) => candidate.name === "Run a full import, build and types cell",
    );
    expect(step?.run).toContain("packages/smoke/src/runner.ts");
    // The spec is an env value, not interpolated into the shell.
    expect(step?.env?.["SPEC"]).toContain('"build":true');
    expect(step?.env?.["SPEC"]).toContain('"types":true');
  });
});
