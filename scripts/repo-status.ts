#!/usr/bin/env node
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { DatasetMeta, PackageRecord } from "../packages/schema/src/types.js";
import {
  fetchRepoState,
  githubRepo,
  type RepoState,
} from "../packages/collector/src/github.js";

/**
 * Reconcile the dataset's repository URLs with GitHub. The collector treats
 * every failed lookup as "unknown" so a network blip cannot move a verdict;
 * that makes renamed and deleted repositories invisible. This report names
 * them, and the archived ones, for the unmaintained audit.
 *
 * It needs `GITHUB_TOKEN` (or `GH_TOKEN`): 111 lookups unauthenticated would
 * exhaust the 60-requests-an-hour limit.
 *
 * `--json` prints the same audit as a document for a monitor instead of the
 * Markdown report; `--out` still writes the Markdown report. `--check-known`
 * keeps its exit code in both modes.
 */

export interface PackageSummary {
  name: string;
  status: string;
}

/** One GitHub repository and every tracked package that points at it. */
export interface AuditedRepo {
  owner: string;
  repo: string;
  packages: PackageSummary[];
}

export type RepoOutcome = "live" | "archived" | "missing" | "unavailable";

export interface RepoAuditEntry {
  repository: string;
  owner: string;
  repo: string;
  state: RepoOutcome;
  /** Why the lookup failed; present only for `unavailable`. */
  reason?: string;
  packages: PackageSummary[];
}

export interface RepoAudit {
  checkedAt: string;
  packages: number;
  counts: { live: number; archived: number; missing: number; unavailable: number };
  /**
   * Archived repositories the edition still marks `ready`. The archive flag
   * only reaches a record on the next collect, so this list is a lag report:
   * it should be empty after a collect has folded the flag in.
   */
  archivedReady: Array<{ repository: string; packages: string[] }>;
  repositories: RepoAuditEntry[];
}

export interface KnownMissingSummary {
  path: string;
  entries: number;
  matches: boolean;
  added: string[];
  recovered: string[];
}

export interface RepoAuditDocument extends RepoAudit {
  dataset: string;
  knownMissing?: KnownMissingSummary;
}

function flag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index] as T);
    }
  });
  await Promise.all(workers);
  return results;
}

function cell(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
}

function packageList(packages: PackageSummary[]): string {
  return packages
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((record) => `\`${record.name}\` (${record.status})`)
    .join(", ");
}

function nameList(names: string[]): string {
  return names
    .slice()
    .sort((a, b) => a.localeCompare(b))
    .map((name) => `\`${name}\``)
    .join(", ");
}

function table(headers: string[], rows: string[][]): string[] {
  if (rows.length === 0) return ["None.", ""];
  return [
    `| ${headers.join(" | ")} |`,
    `|${headers.map(() => "---").join("|")}|`,
    ...rows.map((cells) => `| ${cells.join(" | ")} |`),
    "",
  ];
}

function outcome(state: RepoState): RepoOutcome {
  if (state.status === "missing") return "missing";
  if (state.status === "unavailable") return "unavailable";
  return state.archived ? "archived" : "live";
}

/**
 * Fold the repository groups and their lookup results into the audit. The
 * input is parallel arrays (group `i` has state `i`); the output is sorted by
 * repository so a report is stable between runs.
 */
export function summarize(
  repos: AuditedRepo[],
  states: RepoState[],
  checkedAt: string,
  packageCount: number,
): RepoAudit {
  const entries: RepoAuditEntry[] = repos
    .map((group, index) => {
      const state = states[index] as RepoState;
      const entry: RepoAuditEntry = {
        repository: `https://github.com/${group.owner}/${group.repo}`,
        owner: group.owner,
        repo: group.repo,
        state: outcome(state),
        packages: group.packages
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
      if (state.status === "unavailable") entry.reason = state.reason;
      return entry;
    })
    .sort((a, b) => `${a.owner}/${a.repo}`.localeCompare(`${b.owner}/${b.repo}`));

  const counts = { live: 0, archived: 0, missing: 0, unavailable: 0 };
  for (const entry of entries) counts[entry.state] += 1;

  const archivedReady = entries
    .filter((entry) => entry.state === "archived")
    .map((entry) => ({
      repository: entry.repository,
      packages: entry.packages
        .filter((record) => record.status === "ready")
        .map((record) => record.name),
    }))
    .filter((entry) => entry.packages.length > 0);

  return { checkedAt, packages: packageCount, counts, archivedReady, repositories: entries };
}

export function renderMarkdown(audit: RepoAudit): string {
  const missing = audit.repositories.filter((entry) => entry.state === "missing");
  const archived = audit.repositories.filter((entry) => entry.state === "archived");
  const unavailable = audit.repositories.filter((entry) => entry.state === "unavailable");

  const lines: string[] = [
    "# Repository state",
    "",
    `Checked ${audit.repositories.length} GitHub repositories behind ${audit.packages} tracked packages on ${audit.checkedAt}.`,
    "",
    "| Result | Repositories |",
    "|---|---|",
    `| Live | ${audit.counts.live} |`,
    `| Archived | ${audit.counts.archived} |`,
    `| Missing (404) | ${audit.counts.missing} |`,
    `| Unavailable | ${audit.counts.unavailable} |`,
    "",
    "## Missing (404)",
    "",
    "The repository URL in the registry no longer resolves: renamed, deleted or",
    "made private. These packages carry no archive signal, so their verdict rests",
    "on release age and npm metadata alone.",
    "",
    ...table(
      ["Repository", "Packages"],
      missing.map((entry) => [
        `${entry.owner}/${entry.repo}`,
        cell(packageList(entry.packages)),
      ]),
    ),
    "## Archived",
    "",
    "Archived on GitHub. The engine adds an archive reason on the next collect;",
    "a package is already `unmaintained` when its release age crossed the window.",
    "",
    ...table(
      ["Repository", "Packages"],
      archived.map((entry) => [
        `${entry.owner}/${entry.repo}`,
        cell(packageList(entry.packages)),
      ]),
    ),
    "## Archived but still `ready`",
    "",
    "The repository is archived on GitHub, yet the published edition still marks",
    "at least one of its packages `ready`. The next collect records the archive",
    "as an `unmaintained` reason; a list that survives a collect means the",
    "edition is behind the repository.",
    "",
    `Archived repositories with a ready package: ${audit.archivedReady.length}.`,
    "",
    ...table(
      ["Repository", "Ready packages"],
      audit.archivedReady.map((entry) => [
        entry.repository.replace(/^https:\/\/github\.com\//, ""),
        cell(nameList(entry.packages)),
      ]),
    ),
    "## Unavailable",
    "",
    "The lookup failed for another reason (rate limit, timeout, no flag), so the",
    "repository state is unknown this run.",
    "",
    ...table(
      ["Repository", "Packages", "Reason"],
      unavailable.map((entry) => [
        `${entry.owner}/${entry.repo}`,
        cell(packageList(entry.packages)),
        cell(entry.reason ?? ""),
      ]),
    ),
  ];
  return `${lines.join("\n").trimEnd()}\n`;
}

export function renderJson(document: RepoAuditDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

interface KnownMissing {
  checkedAt: string;
  repositories: string[];
}

/** GitHub paths ignore case and tolerate `.git` and a trailing slash. */
export function canonical(value: string): string {
  return value
    .trim()
    .replace(/\/+$/, "")
    .replace(/\.git$/, "")
    .toLowerCase();
}

/** What a stored allowlist misses, and what it still names but no longer 404s. */
export function knownMissingDrift(
  stored: string[],
  live: string[],
): { added: string[]; recovered: string[] } {
  const storedKeys = new Set(stored.map(canonical));
  const liveKeys = new Set(live.map(canonical));
  return {
    added: live.filter((url) => !storedKeys.has(canonical(url))),
    recovered: stored.filter((url) => !liveKeys.has(canonical(url))),
  };
}

export function knownMissingFile(urls: string[], checkedAt: string): string {
  return `${JSON.stringify(
    {
      checkedAt,
      note: "Generated by pnpm audit:repos --write-known. Regenerate it; do not edit by hand.",
      repositories: [...urls].sort((a, b) => canonical(a).localeCompare(canonical(b))),
    },
    null,
    2,
  )}\n`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dataDir = flag(args, "--data") ?? "data";
  const out = flag(args, "--out");
  const writeKnown = flag(args, "--write-known");
  const knownPath = flag(args, "--known");
  const checkKnown = args.includes("--check-known");
  const asJson = args.includes("--json");
  // With --json, stdout carries the document alone, so every progress message
  // goes to stderr instead of in front of it.
  const say = (message: string): void => {
    if (asJson) console.error(message);
    else console.log(message);
  };
  const token = (process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? "").trim();

  if (!token) {
    console.error("repo-status: set GITHUB_TOKEN (or GH_TOKEN); 111 lookups need authentication.");
    process.exit(1);
  }

  let meta: DatasetMeta;
  let records: PackageRecord[];
  try {
    meta = await readJson<DatasetMeta>(path.join(dataDir, "meta.json"));
    const names = (await readdir(path.join(dataDir, "packages")))
      .filter((name) => name.endsWith(".json"))
      .sort();
    records = [];
    for (const name of names) {
      records.push(await readJson<PackageRecord>(path.join(dataDir, "packages", name)));
    }
  } catch (error) {
    console.error(`repo-status: cannot read ${dataDir} (${(error as Error).message})`);
    process.exit(1);
  }

  const groups = new Map<string, AuditedRepo>();
  for (const record of records) {
    const target = githubRepo(record.repository);
    if (!target) continue;
    const key = `${target.owner}/${target.repo}`.toLowerCase();
    const group = groups.get(key) ?? { ...target, packages: [] };
    group.packages.push(record);
    groups.set(key, group);
  }

  const ordered = [...groups.values()];
  const states = await mapLimit(ordered, 6, (group) =>
    fetchRepoState(`https://github.com/${group.owner}/${group.repo}`, { token }),
  );

  const audit = summarize(
    ordered,
    states,
    meta.generatedAt || new Date().toISOString(),
    records.length,
  );
  const missingUrls = audit.repositories
    .filter((entry) => entry.state === "missing")
    .map((entry) => entry.repository);

  let knownMissing: KnownMissingSummary | undefined;
  if (knownPath) {
    let stored: string[] = [];
    let entries = 0;
    try {
      const parsed = JSON.parse(await readFile(knownPath, "utf8")) as Partial<KnownMissing>;
      stored = Array.isArray(parsed.repositories)
        ? parsed.repositories.filter((value): value is string => typeof value === "string")
        : [];
      entries = stored.length;
    } catch (error) {
      console.error(`repo-status: cannot read ${knownPath} (${(error as Error).message})`);
      process.exitCode = 1;
    }

    const drift = knownMissingDrift(stored, missingUrls);
    knownMissing = {
      path: knownPath,
      entries,
      matches: drift.added.length === 0 && drift.recovered.length === 0,
      added: drift.added,
      recovered: drift.recovered,
    };
    for (const url of drift.added) console.error(`newly missing: ${url}`);
    for (const url of drift.recovered) console.error(`resolves again: ${url}`);

    if (!knownMissing.matches) {
      console.error(
        `repo-status: ${knownPath} is stale; run \`pnpm audit:repos --data ${dataDir} --write-known ${knownPath}\`.`,
      );
      if (checkKnown) process.exitCode = 1;
    } else {
      say(`known-missing matches ${knownPath} (${entries} entries)`);
    }
  }

  if (asJson) {
    const document: RepoAuditDocument = { dataset: dataDir, ...audit };
    if (knownMissing) document.knownMissing = knownMissing;
    console.log(renderJson(document));
  }

  if (out) {
    await writeFile(out, renderMarkdown(audit), "utf8");
    say(`wrote ${out}`);
  } else if (!asJson) {
    console.log(renderMarkdown(audit));
  }

  if (writeKnown) {
    const checkedAt = new Date().toISOString().slice(0, 10);
    await writeFile(writeKnown, knownMissingFile(missingUrls, checkedAt), "utf8");
    say(`wrote ${writeKnown} (${missingUrls.length} missing, checked ${checkedAt})`);
  }
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (entry && import.meta.url === entry) {
  try {
    await main();
  } catch (error) {
    console.error(`repo-status: ${(error as Error).message}`);
    process.exit(1);
  }
}
