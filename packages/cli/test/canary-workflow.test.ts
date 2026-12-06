import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * The canary must stay advisory: next-channel cells only, no controls, and a
 * write path that cannot touch a package record. Read the workflow as written.
 */
const workflow = parse(
  readFileSync(new URL("../../../.github/workflows/canary.yml", import.meta.url), "utf8"),
) as {
  on?: { schedule?: Array<{ cron: string }> };
  jobs: Record<
    string,
    {
      permissions?: Record<string, string>;
      steps?: Array<{ name?: string; run?: string }>;
    }
  >;
};

function runOf(job: string, name: string): string {
  const found = workflow.jobs[job]?.steps?.find((step) => step.name === name);
  if (!found) throw new Error(`${job} has no step named ${name}`);
  return found.run ?? "";
}

describe("canary workflow", () => {
  it("runs daily and plans only next-channel cells without controls", () => {
    expect(workflow.on?.schedule?.map((entry) => entry.cron)).toEqual(["40 5 * * *"]);
    const plan = runOf("plan", "Plan the next-channel batch");
    expect(plan).toContain("--only-next");
    expect(plan).toContain("--no-controls");
  });

  it("validates the batch without requiring control results", () => {
    expect(runOf("report", "Validate the next-channel artifacts")).toContain("--no-controls");
  });

  it("writes only the canary channel and deploys it", () => {
    const publish = runOf("publish", "Write the canary channel");
    expect(publish).toContain("smoke:canary");
    expect(publish).not.toContain("smoke:publish");
    expect(runOf("publish", "Commit the channel to the data branch")).toContain(
      "gh workflow run deploy.yml",
    );
    expect(workflow.jobs["publish"]?.permissions).toEqual({
      contents: "write",
      actions: "write",
    });
  });
});
