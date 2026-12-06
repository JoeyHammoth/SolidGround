import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * A daily comparison is only useful if it checks out the edition production
 * serves and keeps the issue lifecycle. Read the workflow as written.
 */
const workflow = parse(
  readFileSync(new URL("../../../.github/workflows/fixture-drift.yml", import.meta.url), "utf8"),
) as {
  on?: { schedule?: Array<{ cron: string }> };
  jobs: Record<
    string,
    {
      permissions?: Record<string, string>;
      steps?: Array<{ name?: string; run?: string; uses?: string; with?: Record<string, unknown> }>;
    }
  >;
};

const steps = workflow.jobs["drift"]?.steps ?? [];

describe("fixture drift workflow", () => {
  it("runs daily with issues write and checked-out data", () => {
    expect(workflow.on?.schedule?.map((entry) => entry.cron)).toEqual(["20 6 * * *"]);
    expect(workflow.jobs["drift"]?.permissions).toEqual({
      contents: "read",
      issues: "write",
    });
    const checkout = steps.find((step) => step.with?.["path"] === "data");
    expect(checkout?.with?.["ref"]).toBe("data");
  });

  it("compares the fixture against the data branch and records the issue", () => {
    const compare = steps.find(
      (step) => step.name === "Compare the fixture with the published edition",
    );
    expect(compare?.run).toContain("fixtures:drift");
    expect(compare?.run).toContain("--fixtures fixtures/dataset");
    expect(compare?.run).toContain("--data data");
    expect(compare?.run).toContain("--issue");
    expect(compare?.run).toContain("--github-output");
  });

  it("goes red only when the drift state is new", () => {
    const nudge = steps.find((step) => step.name === "Nudge only on a new drift state");
    expect(nudge?.run).toBe("exit 1");
    expect(nudge).toHaveProperty("if");
  });
});
