import { appendFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { syncAuditIssueResult } from "./audit-issue.js";

/**
 * The site builds from `fixtures/dataset` in CI but from the `data` branch in
 * production, so a fixture that lags the published edition makes tests agree
 * with an answer nobody serves. This compares the two editions and keeps one
 * issue open while they disagree; a workflow runs it daily against a fresh
 * `data` checkout.
 */

export const FIXTURE_DRIFT_TITLE =
  "data: the committed fixture statuses drift from the published edition";
export const FIXTURE_DRIFT_CLOSE =
  "The committed fixture matches the published edition again. Closing.";

export interface EditionRow {
  name: string;
  status: string;
  verified: boolean;
}

export interface Edition {
  rows: EditionRow[];
  counts: Record<string, number>;
}

export interface FixtureDrift {
  missingFromFixture: string[];
  missingFromPublished: string[];
  status: { name: string; fixture: string; published: string }[];
  verified: { name: string; fixture: boolean; published: boolean }[];
  counts: { name: string; fixture: number | null; published: number | null }[];
}

export function hasDrift(drift: FixtureDrift): boolean {
  return (
    drift.missingFromFixture.length > 0 ||
    drift.missingFromPublished.length > 0 ||
    drift.status.length > 0 ||
    drift.verified.length > 0 ||
    drift.counts.length > 0
  );
}

/** Compare two editions by package name, then by the published counts. */
export function compareEditions(fixture: Edition, published: Edition): FixtureDrift {
  const fixtureByName = new Map(fixture.rows.map((row) => [row.name, row]));
  const publishedByName = new Map(published.rows.map((row) => [row.name, row]));

  const missingFromFixture = [...publishedByName.keys()]
    .filter((name) => !fixtureByName.has(name))
    .sort();
  const missingFromPublished = [...fixtureByName.keys()]
    .filter((name) => !publishedByName.has(name))
    .sort();

  const status: FixtureDrift["status"] = [];
  const verified: FixtureDrift["verified"] = [];
  for (const [name, fixtureRow] of fixtureByName) {
    const publishedRow = publishedByName.get(name);
    if (!publishedRow) continue;
    if (fixtureRow.status !== publishedRow.status) {
      status.push({ name, fixture: fixtureRow.status, published: publishedRow.status });
    }
    if (fixtureRow.verified !== publishedRow.verified) {
      verified.push({ name, fixture: fixtureRow.verified, published: publishedRow.verified });
    }
  }
  status.sort((a, b) => a.name.localeCompare(b.name));
  verified.sort((a, b) => a.name.localeCompare(b.name));

  const countNames = new Set([...Object.keys(fixture.counts), ...Object.keys(published.counts)]);
  const counts: FixtureDrift["counts"] = [];
  for (const name of [...countNames].sort()) {
    const fixtureCount = fixture.counts[name] ?? null;
    const publishedCount = published.counts[name] ?? null;
    if (fixtureCount !== publishedCount) {
      counts.push({ name, fixture: fixtureCount, published: publishedCount });
    }
  }

  return { missingFromFixture, missingFromPublished, status, verified, counts };
}

export function describeDrift(drift: FixtureDrift): string[] {
  const lines: string[] = [];
  for (const name of drift.missingFromFixture) {
    lines.push(`${name}: published, but missing from the fixture`);
  }
  for (const name of drift.missingFromPublished) {
    lines.push(`${name}: in the fixture, but missing from the published edition`);
  }
  for (const entry of drift.status) {
    lines.push(
      `${entry.name}: fixture "${entry.fixture}", published "${entry.published}"`,
    );
  }
  for (const entry of drift.verified) {
    lines.push(
      `${entry.name}: verified is ${entry.fixture} in the fixture, ${entry.published} published`,
    );
  }
  for (const entry of drift.counts) {
    lines.push(
      `count ${entry.name}: fixture ${entry.fixture ?? "absent"}, published ${entry.published ?? "absent"}`,
    );
  }
  return lines;
}

/**
 * The body is built only from the drift, sorted, so the issue lifecycle's
 * one-comment-per-state rule comments when the drift changes and stays quiet
 * while it repeats.
 */
export function fixtureDriftBody(drift: FixtureDrift): string {
  const lines = describeDrift(drift);
  return [
    "The committed fixture edition in `fixtures/dataset` disagrees with the edition on the `data` branch.",
    lines.length > 0 ? lines.map((line) => `- ${line}`).join("\n") : "- (no differences recorded)",
    [
      "Run `pnpm fixtures:drift --fixtures fixtures/dataset --data data` against a fresh `data` checkout, refresh the drifted records, and commit them.",
      "The fixture is what CI builds the site from, so a stale one makes tests green against an answer production does not serve.",
      "This issue closes when the two editions agree again.",
    ].join(" "),
  ].join("\n\n");
}

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await readFile(file, "utf8")) as unknown;
}

/** Read the index and meta a deployed edition publishes. */
export async function readEdition(dir: string): Promise<Edition> {
  const index = await readJson(path.join(dir, "index.json"));
  if (!Array.isArray(index)) throw new Error(`${dir}/index.json is not an array`);
  const rows: EditionRow[] = index.map((value, position) => {
    if (typeof value !== "object" || value === null) {
      throw new Error(`${dir}/index.json: row ${position} is not an object`);
    }
    const row = value as Record<string, unknown>;
    if (typeof row["name"] !== "string" || typeof row["status"] !== "string") {
      throw new Error(`${dir}/index.json: row ${position} has no name/status`);
    }
    return {
      name: row["name"],
      status: row["status"],
      verified: row["verified"] === true,
    };
  });
  const meta = (await readJson(path.join(dir, "meta.json"))) as { counts?: unknown };
  const counts: Record<string, number> = {};
  if (typeof meta.counts === "object" && meta.counts !== null) {
    for (const [name, value] of Object.entries(meta.counts as Record<string, unknown>)) {
      if (typeof value === "number") counts[name] = value;
    }
  }
  return { rows, counts };
}

function flagValue(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

async function main(argv: string[]): Promise<number> {
  const fixtures = flagValue(argv, "--fixtures") ?? "fixtures/dataset";
  const data = flagValue(argv, "--data") ?? "data";
  const fixture = await readEdition(fixtures);
  const published = await readEdition(data);
  const drift = compareEditions(fixture, published);
  const lines = describeDrift(drift);
  const drifting = hasDrift(drift);

  if (argv.includes("--json")) {
    console.log(JSON.stringify({ drift: drifting, ...drift }, null, 2));
  } else if (lines.length > 0) {
    console.log(`fixture drift: ${lines.length} difference(s)`);
    for (const line of lines) console.log(`  ${line}`);
  } else {
    console.log(`fixture matches ${data}: ${fixture.rows.length} record(s)`);
  }

  const output = process.env["GITHUB_OUTPUT"];
  if (argv.includes("--github-output") && output) {
    appendFileSync(output, `drift=${drifting}\n`);
  }

  if (argv.includes("--issue")) {
    const result = syncAuditIssueResult({
      stale: drifting,
      title: FIXTURE_DRIFT_TITLE,
      body: fixtureDriftBody(drift),
      closeComment: FIXTURE_DRIFT_CLOSE,
    });
    if (argv.includes("--github-output") && output) {
      appendFileSync(output, `outcome=${result.outcome}\n`);
    }
    console.log(`fixture drift issue: ${result.outcome}`);
  }

  if (argv.includes("--check") && drifting) return 1;
  return 0;
}

const invoked = process.argv[1] ?? "";
if (/fixture-drift\.(?:ts|js|mts|mjs)$/.test(invoked)) {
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
