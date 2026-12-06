import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * `planBatch` has accepted `--shard` since #121, but a dispatch form that does
 * not pass it through leaves a large tracked set with only the cap. Read both
 * forms so the input and the flag stay connected.
 */
interface Workflow {
  on?: {
    workflow_dispatch?: {
      inputs?: Record<string, { default?: string; description?: string }>;
    };
  };
  jobs: Record<
    string,
    { steps?: Array<{ name?: string; env?: Record<string, string>; run?: string }> }
  >;
}

function workflow(name: string): Workflow {
  return parse(
    readFileSync(new URL(`../../../.github/workflows/${name}`, import.meta.url), "utf8"),
  ) as Workflow;
}

function planStep(file: string, job: string, stepName: string) {
  const step = (workflow(file).jobs[job]?.steps ?? []).find(
    (candidate) => candidate.name === stepName,
  );
  if (!step) throw new Error(`${file} has no step named ${stepName}`);
  return step;
}

describe("shard dispatch inputs", () => {
  for (const [file, job, step] of [
    ["verify.yml", "plan", "Plan the batch"],
    ["canary.yml", "plan", "Plan the next-channel batch"],
  ] as const) {
    it(`${file} exposes an optional shard and passes it as an argument`, () => {
      const input = workflow(file).on?.workflow_dispatch?.inputs?.["shard"];
      expect(input).toBeDefined();
      expect(input?.default).toBe("");
      const found = planStep(file, job, step);
      expect(found.env?.["SHARD"]).toBe("${{ inputs.shard || '' }}");
      expect(found.run).toContain('if [ -n "$SHARD" ]; then extra+=(--shard "$SHARD"); fi');
      expect(found.run).toContain('"${extra[@]}"');
    });
  }
});
