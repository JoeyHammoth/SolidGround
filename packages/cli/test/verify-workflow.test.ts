import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * The issue lifecycles are unit-tested against a fake `gh`, but nothing proved
 * the workflow actually calls them. This reads the workflow as written, so a
 * dropped step or a missing permission fails the suite instead of silently
 * disarming the nudge.
 */
interface Workflow {
  on?: { schedule?: Array<{ cron: string }> };
  jobs: Record<
    string,
    {
      permissions?: Record<string, string>;
      steps?: Array<{
        id?: string;
        name?: string;
        run?: string;
        if?: string;
        env?: Record<string, string>;
      }>;
    }
  >;
}

function read(file: string): Workflow {
  return parse(
    readFileSync(new URL(`../../../.github/workflows/${file}`, import.meta.url), "utf8"),
  ) as Workflow;
}

const verify = read("verify.yml");
const liveApi = read("live-api.yml");

/** The API job moved out of Verify; the tests still name the job, not the file. */
function job(name: string) {
  const found = verify.jobs[name] ?? liveApi.jobs[name];
  expect(found, `${name} is in neither workflow`).toBeDefined();
  return found;
}

function stepRun(jobName: string, name: string): string {
  const step = job(jobName)?.steps?.find((candidate) => candidate.name === name);
  expect(step, `${jobName} has no step named ${name}`).toBeDefined();
  return step?.run ?? "";
}

describe("verify workflow issue wiring", () => {
  it("keeps the live API check out of the matrix workflow", () => {
    expect(verify.jobs["api"]).toBeUndefined();
    expect(liveApi.jobs["api"]).toBeDefined();
    expect(liveApi.on?.schedule?.map((entry) => entry.cron)).toEqual(["10 5 * * *"]);
  });

  it("lets the audit job own its issue and goes red only for a new state", () => {
    expect(job("audit")?.permissions?.["issues"]).toBe("write");
    const run = stepRun("audit", "Sync the audit issue");
    // The outcome has to leave the step for the nudge to be conditional; a
    // repeated state is already on record and must not fail every night.
    expect(run).toContain("pnpm run audit:issue --stale --github-output");
    expect(run).toContain("pnpm run audit:issue --clean");

    const nudge = job("audit")?.steps?.find(
      (candidate) => candidate.name === "Fail only when the stale state is new to the issue",
    );
    expect(nudge?.if).toContain("steps.issue.outputs.outcome");
    expect(nudge?.if).toContain("'created'");
    expect(nudge?.if).toContain("'commented'");
    expect(nudge?.run).toContain("exit 1");
  });

  it("validates the checked-out dataset on every run", () => {
    expect(stepRun("audit", "Validate the published dataset")).toContain(
      "pnpm run validate data",
    );
  });

  it("announces the publish gate from the job that already reads the control log", () => {
    const run = stepRun("audit", "Announce the publish gate");
    expect(run).toContain("pnpm run smoke:gate");
    expect(run).toContain("--meta data/meta.json");
    expect(run).toContain("--notify");
  });

  it("closes the gate reminder from the publish job", () => {
    expect(job("publish")?.permissions?.["issues"]).toBe("write");
    expect(stepRun("publish", "Close the gate notification")).toContain(
      "pnpm run smoke:gate --close",
    );
  });

  it("routes schema drift and a stale recorder to separate issues", () => {
    expect(stepRun("api", "Validate the deployed JSON against its schemas")).toContain(
      "pnpm run check:live --github-output",
    );
    const drift = stepRun("api", "Sync the API drift issue");
    expect(drift).toContain('steps.live.outputs.schema');
    expect(drift).not.toContain("steps.live.outputs.recorder");

    const recorder = stepRun("api", "Sync the recorder-staleness issue");
    expect(recorder).toContain("pnpm run api:issue --recorder --stale --github-output");
    expect(recorder).toContain("pnpm run api:issue --recorder --clean");

    const nudge = job("api")?.steps?.find(
      (candidate) => candidate.name === "Fail only when the recorder state is new to the issue",
    );
    expect(nudge?.if).toContain("steps.recorder.outputs.outcome");
    expect(nudge?.if).toContain("'created'");
    expect(nudge?.if).toContain("'commented'");
  });

  it("records the live check as passed only when both kinds are clean", () => {
    const record = stepRun("api", "Record the result for /health/");
    expect(record).toContain('steps.live.outputs.schema');
    expect(record).toContain('steps.live.outputs.recorder');
  });

  it("proposes the fixture refresh as a pull request instead of pushing main", () => {
    expect(job("api")?.permissions?.["pull-requests"]).toBe("write");
    const run = stepRun("api", "Refresh the recorded API fixture");
    expect(run).toContain("pnpm run smoke:fixture");
    expect(run).toContain("automation/api-fixture");
    expect(run).toContain("gh pr create");
    expect(run).toContain("Allow GitHub Actions to create and approve");
  });

  it("turns a blocked refresh into an issue and closes it when unblocked", () => {
    const run = stepRun("api", "Refresh the recorded API fixture");
    expect(run).toContain("pnpm run automation:issue --blocked");
    expect(run).toContain("pnpm run automation:issue --clear");
    // The lag goes into the issue so a worse one comments again.
    expect(run).toContain('--blocked --fixture "${{ steps.live.outputs.fixture }}"');
  });

  it("hands the blocker issue's number to the record step", () => {
    expect(stepRun("api", "Refresh the recorded API fixture")).toContain("--github-output");
    const record = stepRun("api", "Record the result for /health/");
    expect(record).toContain("steps.refresh.outputs.issue");
    expect(record).toContain("issue: (if $issue");
  });

  it("turns a two-batch lag into a red run", () => {
    const step = job("api")?.steps?.find(
      (candidate) => candidate.name === "Fail when the recording is more than one batch behind",
    );
    expect(step?.if).toContain("'stale'");
    expect(step?.run).toContain("exit 1");
  });

  it("can use a maintainer token, falling back to the workflow token", () => {
    const step = job("api")?.steps?.find(
      (candidate) => candidate.name === "Refresh the recorded API fixture",
    );
    expect(step?.env?.["GH_TOKEN"]).toContain("secrets.FIXTURE_REFRESH_TOKEN");
    expect(step?.env?.["GH_TOKEN"]).toContain("github.token");
  });

  it("reads the recorded run from the trigger commit, not the refreshed tree", () => {
    // The refresh step before this one checks out a branch, rebuilds the
    // fixture and commits, so HEAD and the working tree name a newer run than
    // the one the verdict was computed from. Run the step's own command to
    // prove it still answers with the trigger commit's lastRun.
    const run = stepRun("api", "Record the result for /health/");
    const line = run
      .split("\n")
      .map((candidate) => candidate.trim())
      .find((candidate) => candidate.startsWith("recorded="));
    expect(line, "the record step no longer reads a recorded timestamp").toBeDefined();

    const repo = mkdtempSync(join(tmpdir(), "sg-recorded-"));
    const live = join(repo, "fixtures", "live");
    mkdirSync(live, { recursive: true });
    const writeFixture = (lastRun: string) =>
      writeFileSync(join(live, "controls.json"), `${JSON.stringify({ lastRun }, null, 2)}\n`);
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: repo, encoding: "utf8" });
    git("init", "-q");
    git("config", "user.name", "test");
    git("config", "user.email", "test@example.com");
    writeFixture("2026-01-01T00:00:00.000Z");
    git("add", "-A");
    git("commit", "-q", "-m", "recorded fixture");
    const trigger = git("rev-parse", "HEAD").trim();

    git("checkout", "-q", "-b", "automation/api-fixture");
    writeFixture("2026-02-02T00:00:00.000Z");
    git("commit", "-q", "-am", "refreshed fixture");

    const recorded = execFileSync("bash", ["-c", `${line}\nprintf '%s' "$recorded"`], {
      cwd: repo,
      encoding: "utf8",
      env: { ...process.env, GITHUB_SHA: trigger },
    });
    expect(recorded).toBe("2026-01-01T00:00:00.000Z");
  });

  it("records what the refresh step did, so the page cannot promise a pull request", () => {
    const refresh = stepRun("api", "Refresh the recorded API fixture");
    expect(refresh).toContain("refresh=opened");
    expect(refresh).toContain("refresh=blocked");
    expect(refresh).toContain("refresh=current");

    const run = stepRun("api", "Record the result for /health/");
    expect(run).toContain("steps.refresh.outputs.refresh");
    expect(run).toContain("refresh: (if $refresh");
  });

  it("records the fixture verdict for the health page", () => {
    const run = stepRun("api", "Record the result for /health/");
    expect(run).toContain("fixture: (if $fixture");
    // The refresh step checks out its own branch and rewrites the fixture, so
    // the recorded run has to come from the commit the status describes.
    expect(run).toContain('git show "${GITHUB_SHA}:fixtures/live/controls.json"');
  });
});
