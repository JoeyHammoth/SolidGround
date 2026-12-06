import { appendFileSync } from "node:fs";
import { syncAuditIssue, type AuditIssueOutcome, type GhRunner } from "./audit-issue.js";

/**
 * The deployed JSON is the public contract, so drift earns an issue rather than
 * only a red run someone might not read. The lifecycle is the same one the
 * blocked-package audit uses: one open issue, a comment while it lasts, closed
 * on the next clean check.
 */

export const API_ISSUE_TITLE = "api: the deployed JSON no longer matches its schemas";

export const API_ISSUE_BODY = [
  "`pnpm check:live` reports that a published JSON endpoint fails its schema, names the wrong `$schema`, or cannot be fetched.",
  "Run it locally for the details, fix the endpoint or its schema, and rebuild the site. This issue closes on the next scheduled run that passes.",
  "If only the recorded fixture is behind, refresh it with `curl https://joeyhammoth.github.io/SolidGround/api/v1/controls.json > fixtures/live/controls.json`.",
].join("\n\n");

export const API_CLOSE_COMMENT =
  "Every published endpoint matches its schema again. Closing.";

/**
 * A recorded check that has gone quiet is a different failure from a document
 * that no longer validates: every schema passes in the first case. It gets its
 * own issue so the title names what actually happened.
 */
export const RECORDER_ISSUE_TITLE = "api: the recorded deployed-API check is stale";

export const RECORDER_ISSUE_BODY = [
  "`pnpm check:live` found `/api/v1/api-check.json` older than the recorder window: the published documents still validate, but the `live API` job has not written a fresh check.",
  "Read the `live API` job for the missing or failed run. A single late scheduled run can also trip this; the next successful run writes a fresh timestamp and closes the issue.",
].join("\n\n");

export const RECORDER_CLOSE_COMMENT =
  "The recorded deployed-API check is fresh again. Closing.";

export function syncApiIssue(options: { stale: boolean; run?: GhRunner }): AuditIssueOutcome {
  return syncAuditIssue({
    stale: options.stale,
    ...(options.run ? { run: options.run } : {}),
    title: API_ISSUE_TITLE,
    body: API_ISSUE_BODY,
    closeComment: API_CLOSE_COMMENT,
  });
}

export function syncRecorderIssue(options: {
  stale: boolean;
  run?: GhRunner;
}): AuditIssueOutcome {
  return syncAuditIssue({
    stale: options.stale,
    ...(options.run ? { run: options.run } : {}),
    title: RECORDER_ISSUE_TITLE,
    body: RECORDER_ISSUE_BODY,
    closeComment: RECORDER_CLOSE_COMMENT,
  });
}

async function main(argv: string[]): Promise<number> {
  const stale = argv.includes("--stale");
  const clean = argv.includes("--clean");
  const recorder = argv.includes("--recorder");
  if (stale === clean) {
    console.error("usage: api-issue.ts <--stale|--clean> [--recorder] [--github-output]");
    return 2;
  }
  const outcome = recorder
    ? syncRecorderIssue({ stale })
    : syncApiIssue({ stale });
  const output = process.env["GITHUB_OUTPUT"];
  if (argv.includes("--github-output") && output) {
    appendFileSync(output, `outcome=${outcome}\n`);
  }
  console.log(`${recorder ? "recorder" : "api"} issue: ${outcome}`);
  return 0;
}

const invoked = process.argv[1] ?? "";
if (/api-issue\.(?:ts|js|mts|mjs)$/.test(invoked)) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    },
  );
}
