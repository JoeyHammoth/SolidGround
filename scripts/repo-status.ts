#!/usr/bin/env node
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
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
 */

interface Group {
  owner: string;
  repo: string;
  packages: PackageRecord[];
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

function packageList(group: Group): string {
  return group.packages
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((record) => `\`${record.name}\` (${record.status})`)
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

function render(groups: Group[], states: RepoState[], checkedAt: string, total: number): string {
  const rows = groups.map((group, index) => ({ group, state: states[index] as RepoState }));
  const missing = rows.filter((row) => row.state.status === "missing");
  const archived = rows.filter(
    (row) => row.state.status === "ok" && row.state.archived,
  );
  const unavailable = rows.filter((row) => row.state.status === "unavailable");
  const ok = rows.length - missing.length - archived.length - unavailable.length;

  const lines: string[] = [
    "# Repository state",
    "",
    `Checked ${groups.length} GitHub repositories behind ${total} tracked packages on ${checkedAt}.`,
    "",
    "| Result | Repositories |",
    "|---|---|",
    `| Live | ${ok} |`,
    `| Archived | ${archived.length} |`,
    `| Missing (404) | ${missing.length} |`,
    `| Unavailable | ${unavailable.length} |`,
    "",
    "## Missing (404)",
    "",
    "The repository URL in the registry no longer resolves: renamed, deleted or",
    "made private. These packages carry no archive signal, so their verdict rests",
    "on release age and npm metadata alone.",
    "",
    ...table(
      ["Repository", "Packages"],
      missing.map((row) => [
        `${row.group.owner}/${row.group.repo}`,
        cell(packageList(row.group)),
      ]),
    ),
    "## Archived",
    "",
    "Archived on GitHub. The engine adds an archive reason on the next collect;",
    "a package is already `unmaintained` when its release age crossed the window.",
    "",
    ...table(
      ["Repository", "Packages"],
      archived.map((row) => [
        `${row.group.owner}/${row.group.repo}`,
        cell(packageList(row.group)),
      ]),
    ),
    "## Unavailable",
    "",
    "The lookup failed for another reason (rate limit, timeout, no flag), so the",
    "repository state is unknown this run.",
    "",
    ...table(
      ["Repository", "Packages", "Reason"],
      unavailable.map((row) => [
        `${row.group.owner}/${row.group.repo}`,
        cell(packageList(row.group)),
        cell((row.state as { reason: string }).reason),
      ]),
    ),
  ];
  return `${lines.join("\n").trimEnd()}\n`;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

const args = process.argv.slice(2);
const dataDir = flag(args, "--data") ?? "data";
const out = flag(args, "--out");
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

const groups = new Map<string, Group>();
for (const record of records) {
  const target = githubRepo(record.repository);
  if (!target) continue;
  const key = `${target.owner}/${target.repo}`.toLowerCase();
  const group = groups.get(key) ?? { ...target, packages: [] };
  group.packages.push(record);
  groups.set(key, group);
}

const ordered = [...groups.values()].sort((a, b) =>
  `${a.owner}/${a.repo}`.localeCompare(`${b.owner}/${b.repo}`),
);
const states = await mapLimit(ordered, 6, (group) =>
  fetchRepoState(`https://github.com/${group.owner}/${group.repo}`, { token }),
);

const report = render(ordered, states, meta.generatedAt || new Date().toISOString(), records.length);

if (out) {
  await writeFile(out, report, "utf8");
  console.log(`wrote ${out}`);
} else {
  console.log(report);
}
