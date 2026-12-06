import { appendFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { syncAuditIssue, type AuditIssueOutcome, type GhRunner } from "./audit-issue.js";

/**
 * The scanner's rules are derived from what Solid publishes. A new Solid
 * release that adds or removes an export therefore changes the evidence every
 * verdict rests on, which deserves a human review rather than a silent rewrite.
 * This owns the issue lifecycle; the workflow rebuilds the surface and calls it.
 */

export const RULES_ISSUE_TITLE = "rules: the Solid 2 export surface moved";

export interface SurfaceFile {
  versions?: Record<string, string>;
  exports?: Record<string, string[]>;
}

export interface SurfaceChange {
  package: string;
  before: string | null;
  after: string | null;
  added: string[];
  removed: string[];
}

/** Every package whose version or export list differs, stable and complete. */
export function diffSurfaces(before: SurfaceFile, after: SurfaceFile): SurfaceChange[] {
  const packages = new Set([
    ...Object.keys(before.versions ?? {}),
    ...Object.keys(before.exports ?? {}),
    ...Object.keys(after.versions ?? {}),
    ...Object.keys(after.exports ?? {}),
  ]);
  const changes: SurfaceChange[] = [];
  for (const name of [...packages].sort()) {
    const previous = new Set(before.exports?.[name] ?? []);
    const next = new Set(after.exports?.[name] ?? []);
    const added = [...next].filter((value) => !previous.has(value)).sort();
    const removed = [...previous].filter((value) => !next.has(value)).sort();
    const beforeVersion = before.versions?.[name] ?? null;
    const afterVersion = after.versions?.[name] ?? null;
    if (added.length === 0 && removed.length === 0 && beforeVersion === afterVersion) continue;
    changes.push({ package: name, before: beforeVersion, after: afterVersion, added, removed });
  }
  return changes;
}

function names(values: string[]): string {
  return values.length > 0 ? values.map((value) => `\`${value}\``).join(", ") : "—";
}

/** The issue body names the diff, so a reviewer does not rebuild it by hand. */
export function rulesIssueBody(changes: readonly SurfaceChange[]): string {
  const rows = changes.map(
    (change) =>
      `| \`${change.package}\` | \`${change.before ?? "absent"}\` | \`${change.after ?? "absent"}\` | ${names(change.added)} | ${names(change.removed)} |`,
  );
  return [
    "The committed Solid 2 export surface no longer matches what npm publishes.",
    "",
    "| Package | Was | Now | Added | Removed |",
    "| --- | --- | --- | --- | --- |",
    ...rows,
    "",
    "Rules are never rewritten automatically. Review the names above, update the replacement hints in `rules/removed-apis.yml` where a name moved, then record the new surface with `pnpm --filter @solid-ground/scanner surface` and commit it. This issue closes on the next run that finds the surface unchanged.",
  ].join("\n");
}

export function syncRulesIssue(options: {
  changes: readonly SurfaceChange[];
  run?: GhRunner;
}): AuditIssueOutcome {
  return syncAuditIssue({
    stale: options.changes.length > 0,
    ...(options.run ? { run: options.run } : {}),
    title: RULES_ISSUE_TITLE,
    body: rulesIssueBody(options.changes),
    closeComment: "The committed export surface matches the published packages again. Closing.",
  });
}

function flagValue(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

async function readSurface(file: string): Promise<SurfaceFile> {
  return JSON.parse(await readFile(path.resolve(file), "utf8")) as SurfaceFile;
}

async function main(argv: string[]): Promise<number> {
  const committed = flagValue(argv, "--committed") ?? "rules/solid2-surface.json";
  const observed = flagValue(argv, "--observed");
  if (!observed) {
    console.error("usage: rules-drift.ts --observed <surface.json> [--committed <file>] [--github-output]");
    return 2;
  }

  const changes = diffSurfaces(await readSurface(committed), await readSurface(observed));
  const outcome = syncRulesIssue({ changes });

  for (const change of changes) {
    console.log(
      `${change.package}: ${change.before ?? "absent"} -> ${change.after ?? "absent"}` +
        ` (+${change.added.length}/-${change.removed.length})`,
    );
  }
  if (changes.length === 0) {
    console.log(`rules drift: ${committed} matches the published surface`);
  } else {
    console.log(`rules drift: ${changes.length} package(s) changed`);
  }

  const output = process.env["GITHUB_OUTPUT"];
  if (argv.includes("--github-output") && output) {
    appendFileSync(output, `outcome=${outcome}\n`);
  }
  return 0;
}

const invoked = process.argv[1] ?? "";
if (/rules-drift\.(?:ts|js|mts|mjs)$/.test(invoked)) {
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
