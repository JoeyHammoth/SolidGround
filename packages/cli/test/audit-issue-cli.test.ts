import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUDIT_ISSUE_BODY } from "../src/audit-issue.js";

/**
 * The audit job reserves its red run for a state the issue had not recorded
 * yet, and reads that from `$GITHUB_OUTPUT`. A command that printed the
 * outcome but wrote nothing would leave the nudge permanently disarmed, so
 * this runs the CLI against a fake `gh` for both answers.
 */
const CLI = "packages/cli/src/audit-issue.ts";

function run(openIssues: string, lastComment = ""): { output: string; outcome: string } {
  const dir = mkdtempSync(join(tmpdir(), "sg-audit-gh-"));
  const githubOutput = join(dir, "github-output");
  writeFileSync(githubOutput, "");
  const gh = join(dir, "gh");
  writeFileSync(
    gh,
    [
      "#!/bin/sh",
      'if [ "$1" = "issue" ] && [ "$2" = "list" ]; then',
      '  printf "%s" "${LIST_OUTPUT:-}"',
      "  exit 0",
      "fi",
      'if [ "$1" = "issue" ] && [ "$2" = "view" ]; then',
      '  printf "%s" "${LAST_COMMENT:-}"',
      "  exit 0",
      "fi",
      'if [ "$1" = "issue" ] && [ "$2" = "create" ]; then',
      "  printf 'https://github.com/JoeyHammoth/SolidGround/issues/95\\n'",
      "  exit 0",
      "fi",
      "exit 0",
      "",
    ].join("\n"),
  );
  chmodSync(gh, 0o755);

  const output = execFileSync(
    process.execPath,
    ["--import", "tsx", CLI, "--stale", "--github-output"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH ?? ""}`,
        GITHUB_OUTPUT: githubOutput,
        LIST_OUTPUT: openIssues,
        LAST_COMMENT: lastComment,
      },
    },
  );
  return { output, outcome: readFileSync(githubOutput, "utf8") };
}

// Each case spawns Node plus tsx plus the fake gh, so a parallel suite can push
// a single case past the 5 s default even though it takes about 1 s alone.
describe("audit:issue --github-output", { timeout: 20_000 }, () => {
  it("reports a created issue so the workflow can nudge", () => {
    const { output, outcome } = run("");
    expect(output).toContain("audit issue: created");
    expect(outcome).toBe("outcome=created\n");
  });

  it("reports an unchanged issue so a repeated state stays green", () => {
    const { output, outcome } = run("41", AUDIT_ISSUE_BODY);
    expect(output).toContain("audit issue: unchanged");
    expect(outcome).toBe("outcome=unchanged\n");
  });

  it("reports a changed state as a new comment", () => {
    const { outcome } = run("41", "an older report");
    expect(outcome).toBe("outcome=commented\n");
  });
});
