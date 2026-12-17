import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { validateCanary, validateSmokeResult } from "@solid-ground/schema";
import type {
  PackageRecord,
  SmokeChannel,
  SmokeResult,
  SolidState,
} from "@solid-ground/schema";
import { checkControls, controlCells, isControlResult } from "./controls.js";
import { announceGate, closeGateIssue, gateState } from "./gate.js";
import { buildCanary } from "./canary.js";
import { artifactId, cellId, planBatch } from "./plan.js";
import type { CellSource, SmokeCell, SmokeSteps } from "./plan.js";
import { CONTROL_HISTORY_FILE, loadPolicy, publishBatch } from "./publish.js";
import {
  AUDIT_DAYS,
  DEFAULT_RETENTION_DAYS,
  compactControlLog,
  controlsResponse,
  describeControls,
  groupControlFailures,
  readControlLog,
  summarizeControls,
} from "./status.js";

/**
 * The plan, report, publish and status steps of `verify.yml`, on a laptop:
 *
 *   pnpm smoke:plan --data data --packages "@solidjs/meta" --max-cells 3
 *   pnpm smoke:report --dir results --out smoke/results.ndjson
 *   pnpm smoke:publish --data data --results smoke/results.ndjson
 *   pnpm smoke:status
 *
 * Each command is thin: selection lives in `plan.ts`, trust in `controls.ts`,
 * the write path in `publish.ts`, and the audit trail in `status.ts`.
 */

interface PlannedCell extends SmokeCell {
  /** Filesystem-safe identity, used as the CI artifact name. */
  id: string;
  steps: SmokeSteps;
  source: CellSource;
}

function flagValue(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

function parseShard(value: string | undefined): { index: number; count: number } | undefined {
  if (value === undefined) return undefined;
  const match = /^(\d+)\/(\d+)$/.exec(value);
  if (!match) throw new Error("--shard must be <index>/<count>, e.g. 0/4");
  const index = Number(match[1]);
  const count = Number(match[2]);
  if (count < 1 || index >= count) {
    throw new Error(`--shard ${value}: index must be less than count and count at least 1`);
  }
  return { index, count };
}

async function readJsonFile(file: string): Promise<unknown> {
  return JSON.parse(await readFile(file, "utf8")) as unknown;
}

async function readRecords(
  dir: string,
  only: string[],
): Promise<PackageRecord[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const records: PackageRecord[] = [];
  for (const name of names.sort()) {
    if (!name.endsWith(".json")) continue;
    const parsed = (await readJsonFile(path.join(dir, name))) as PackageRecord;
    if (only.length > 0 && !only.includes(parsed.name)) continue;
    records.push(parsed);
  }
  return records;
}

async function readKnown(dir: string): Promise<SmokeResult[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const known: SmokeResult[] = [];
  for (const name of names.sort()) {
    if (!name.endsWith(".json")) continue;
    const parsed = await readJsonFile(path.join(dir, name));
    if (validateSmokeResult(parsed).length === 0)
      known.push(parsed as SmokeResult);
  }
  return known;
}

async function planCommand(args: string[]): Promise<number> {
  const dataDir = flagValue(args, "--data") ?? "data";
  const out = flagValue(args, "--out");
  const maxCells = Number(flagValue(args, "--max-cells") ?? "20");
  const shard = parseShard(flagValue(args, "--shard"));
  const only = (flagValue(args, "--packages") ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  const force = args.includes("--force");
  const includeControls = !args.includes("--no-controls");
  const onlyNext = args.includes("--only-next");

  const meta = (await readJsonFile(path.join(dataDir, "meta.json"))) as {
    solid?: SolidState;
  };
  const solid = meta.solid;
  if (!solid?.stable2)
    throw new Error(`${dataDir}/meta.json carries no solid.stable2`);

  const records = await readRecords(path.join(dataDir, "packages"), only);
  const known = await readKnown(path.join(dataDir, "smoke"));
  const planned = planBatch({
    records,
    solid,
    known,
    force,
    maxCells,
    includeNext: onlyNext || args.includes("--include-next"),
    ...(onlyNext ? { channel: "next" as SmokeChannel } : {}),
    ...(shard ? { shard } : {}),
  });

  const cells: PlannedCell[] = [];
  if (includeControls) cells.push(...controlCells(solid.stable2));
  for (const cell of planned) {
    const record = records.find((candidate) => candidate.name === cell.name);
    cells.push({
      ...cell,
      id: artifactId(cell),
      // A package without types is `null`, never `false`: the step was not
      // attempted, which is a different fact from a failed type check.
      steps: { import: true, build: true, types: record?.shipsTypes ?? true },
      source: { kind: "registry" },
    });
  }

  const payload = { solid, cells };
  if (out)
    await writeFile(out, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  const controlCount = cells.length - planned.length;
  console.log(
    `planned ${planned.length} package cells and ${controlCount} controls against solid ${solid.stable2}` +
      (shard ? ` shard ${shard.index}/${shard.count}` : ""),
  );
  return 0;
}

/** Every artifact file under a path; `.ndjson` batches and `.json` cells both. */
async function resultFiles(dir: string): Promise<string[]> {
  const info = await stat(dir).catch(() => null);
  if (!info) return [];
  const wanted = (name: string): boolean =>
    name.endsWith(".json") || name.endsWith(".ndjson");
  if (info.isFile()) return wanted(dir) ? [dir] : [];
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await resultFiles(full)));
    else if (wanted(entry.name)) files.push(full);
  }
  return files;
}

/** Parse one artifact file into results, collecting every problem it carries. */
async function parseResultFile(
  file: string,
): Promise<{ results: SmokeResult[]; failures: string[] }> {
  const results: SmokeResult[] = [];
  const failures: string[] = [];
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    return { results, failures: [`${file}: ${(error as Error).message}`] };
  }
  const values: unknown[] = [];
  if (file.endsWith(".ndjson")) {
    text.split("\n").forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        values.push(JSON.parse(trimmed));
      } catch (error) {
        failures.push(
          `${file}: line ${index + 1}: invalid JSON (${(error as Error).message})`,
        );
      }
    });
  } else {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed)) values.push(...parsed);
      else values.push(parsed);
    } catch (error) {
      failures.push(`${file}: invalid JSON (${(error as Error).message})`);
    }
  }
  for (const value of values) {
    const messages = validateSmokeResult(value);
    if (messages.length > 0) {
      for (const message of messages) failures.push(`${file}: ${message}`);
      continue;
    }
    results.push(value as SmokeResult);
  }
  return { results, failures };
}

async function readBatch(
  target: string,
): Promise<{ results: SmokeResult[]; failures: string[] }> {
  const results: SmokeResult[] = [];
  const failures: string[] = [];
  for (const file of await resultFiles(target)) {
    const parsed = await parseResultFile(file);
    results.push(...parsed.results);
    failures.push(...parsed.failures);
  }
  return { results, failures };
}

async function reportCommand(args: string[]): Promise<number> {
  const dir = flagValue(args, "--dir") ?? "results";
  const out = flagValue(args, "--out");
  const controlsOut =
    flagValue(args, "--controls-out") ??
    (out ? path.join(path.dirname(out), "controls.jsonl") : undefined);
  const { results, failures } = await readBatch(dir);

  if (!args.includes("--no-controls")) failures.push(...checkControls(results));

  // The control log is written even when the batch is discarded: a failed run
  // is exactly what the two-week audit has to be able to see later.
  const controls = results
    .filter((result) => isControlResult(result))
    .sort((a, b) =>
      a.name === b.name ? a.at.localeCompare(b.at) : a.name.localeCompare(b.name),
    );
  if (controlsOut && controls.length > 0) {
    await mkdir(path.dirname(controlsOut), { recursive: true });
    await writeFile(
      controlsOut,
      `${controls.map((result) => JSON.stringify(result)).join("\n")}\n`,
      "utf8",
    );
  }

  if (failures.length > 0) {
    for (const failure of failures) console.error(`discard: ${failure}`);
    console.error(
      `batch discarded: ${failures.length} problem(s); no records were written. A batch without trustworthy controls must not change a record.`,
    );
    return 1;
  }

  const sorted = [...results].sort((a, b) =>
    cellId(a).localeCompare(cellId(b)),
  );
  const ndjson = `${sorted.map((result) => JSON.stringify(result)).join("\n")}\n`;
  if (out) {
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, ndjson, "utf8");
  } else {
    process.stdout.write(ndjson);
  }
  console.log(`${results.length} results, controls passed`);
  return 0;
}

/**
 * Write the advisory canary channel. It reads validated results, keeps the next
 * channel only, and writes a separate file; it never touches a package record.
 */
async function canaryCommand(args: string[]): Promise<number> {
  const dataDir = flagValue(args, "--data") ?? "data";
  const target = flagValue(args, "--results") ?? "smoke/results.ndjson";
  const out = flagValue(args, "--out") ?? path.join(dataDir, "smoke", "canary.json");

  const meta = (await readJsonFile(path.join(dataDir, "meta.json"))) as {
    solid?: SolidState;
  };
  const { results, failures } = await readBatch(target);
  if (failures.length > 0) {
    for (const failure of failures) console.error(`reject: ${failure}`);
    console.error("canary batch rejected: nothing was written.");
    return 1;
  }

  // Merge with the previous channel so a batch that lost one cell's artifact
  // keeps that package's last result instead of silently dropping it.
  let previous: SmokeResult[] = [];
  try {
    const parsed = (await readJsonFile(out)) as { results?: unknown };
    if (!Array.isArray(parsed.results)) throw new Error(`${out} has no results array`);
    for (const problem of validateCanary(parsed)) {
      throw new Error(`${out} is invalid: ${problem}`);
    }
    previous = parsed.results as SmokeResult[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const file = buildCanary([...previous, ...results], { next: meta.solid?.next ?? null });
  if (file.results.length === 0) {
    console.error(`no next-channel results in ${target}; nothing to write`);
    return 1;
  }
  const problems = validateCanary(file);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`invalid canary: ${problem}`);
    return 1;
  }

  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, `${JSON.stringify(file, null, 2)}\n`, "utf8");
  console.log(
    `wrote ${out}: ${file.results.length} next-channel result(s) against solid ${file.solid ?? "unknown"}`,
  );
  return 0;
}

async function publishCommand(args: string[]): Promise<number> {
  const dataDir = flagValue(args, "--data") ?? "data";
  const target = flagValue(args, "--results") ?? "smoke/results.ndjson";
  const policy = await loadPolicy(flagValue(args, "--policy") ?? "rules/status-policy.yml");
  const dryRun = args.includes("--dry-run");

  const { results, failures } = await readBatch(target);
  if (failures.length > 0) {
    for (const failure of failures) console.error(`reject: ${failure}`);
    console.error("batch rejected: nothing was written.");
    return 1;
  }
  if (results.length === 0) {
    console.error(`no results in ${target}; nothing to publish`);
    return 1;
  }

  const skipAudit = args.includes("--skip-audit");
  if (skipAudit && !dryRun) {
    console.warn(
      "warning: --skip-audit bypasses the two-week control gate; only a maintainer bootstrap should use it.",
    );
  }
  const outcome = await publishBatch({
    dataDir,
    results,
    policy,
    dryRun,
    requireControls: !args.includes("--no-controls"),
    requireAudit: !skipAudit,
  });

  const prefix = outcome.dryRun ? "would publish" : "published";
  console.log(
    `${prefix}: ${outcome.changed.length} record(s) changed, ${outcome.unchanged} unchanged; ` +
      `${outcome.verified.length} gained verified, ${outcome.withdrawn.length} withdrawn; ` +
      `${outcome.controls} control result(s) recorded`,
  );
  for (const name of outcome.verified) console.log(`  verified: ${name}`);
  for (const name of outcome.withdrawn) console.log(`  withdrawn: ${name}`);
  return 0;
}

async function statusCommand(args: string[]): Promise<number> {
  const file = flagValue(args, "--file") ?? path.join("data", CONTROL_HISTORY_FILE);
  const last = Number(flagValue(args, "--last") ?? "14");
  const asJson = args.includes("--json");
  const { results, summaries } = await readControlLog(file);
  const history = summarizeControls(results);

  if (history.days.length === 0 && summaries.length === 0) {
    console.log(
      asJson
        ? JSON.stringify({ days: [], summaries: [], streak: 0, lastRun: null, auditMet: false })
        : `no control history at ${file} yet`,
    );
    return 0;
  }
  if (asJson) {
    console.log(
      JSON.stringify({
        days: history.days.slice(-last).map((day) => ({
          ...day,
          groups: groupControlFailures(day.failures),
        })),
        summaries,
        streak: history.streak,
        lastRun: history.lastRun,
        auditMet: history.auditMet,
      }),
    );
  } else {
    for (const line of describeControls(history, last, summaries)) console.log(line);
    for (const day of history.days.slice(-last)) {
      if (day.clean) continue;
      console.log(`  ${day.day}  ${day.failures.length} failure(s)`);
      for (const group of groupControlFailures(day.failures)) {
        console.log(`    ${group.subject}: ${group.details.join("; ")}`);
      }
    }
  }
  if (args.includes("--strict") && !(history.days.at(-1) as { clean: boolean }).clean) {
    console.error("the newest control day is not clean");
    return 1;
  }
  return 0;
}

async function publishedEdition(metaFile: string | undefined): Promise<boolean> {
  if (!metaFile) return false;
  try {
    const meta = (await readJsonFile(metaFile)) as { lastSuccessfulVerify?: unknown };
    return typeof meta.lastSuccessfulVerify === "string" && meta.lastSuccessfulVerify.length > 0;
  } catch {
    return false;
  }
}

async function gateCommand(args: string[]): Promise<number> {
  const asJson = args.includes("--json");
  if (args.includes("--close")) {
    const outcome = closeGateIssue();
    console.log(asJson ? JSON.stringify({ issue: outcome }) : `gate issue: ${outcome}`);
    return 0;
  }
  const file = flagValue(args, "--file") ?? path.join("data", CONTROL_HISTORY_FILE);
  const { results } = await readControlLog(file);
  const state = gateState(summarizeControls(results));

  if (!args.includes("--notify")) {
    if (asJson) {
      console.log(JSON.stringify(state));
    } else {
      console.log(
        `${state.streak} clean control day(s) in a row; ${AUDIT_DAYS} required; ` +
          `two-week gate ${state.ready ? "met" : "not met"}`,
      );
      if (state.ready) console.log("run with --notify to open the publish reminder issue");
    }
    return 0;
  }

  const published = await publishedEdition(flagValue(args, "--meta"));
  const issue = announceGate({ ready: state.ready, streak: state.streak, published });
  console.log(asJson ? JSON.stringify({ ...state, issue }) : `gate issue: ${issue}`);
  return 0;
}

/**
 * Write the fixture the offline API test validates. The control log is the only
 * input, so the recorded answer is exactly what the next deploy will serve —
 * which is what keeps `pnpm check:live --strict` meaningful.
 */
async function fixtureCommand(args: string[]): Promise<number> {
  const file = flagValue(args, "--file") ?? path.join("data", CONTROL_HISTORY_FILE);
  const out = flagValue(args, "--out") ?? path.join("fixtures", "live", "controls.json");
  const { results } = await readControlLog(file);
  const history = summarizeControls(results);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(
    out,
    `${JSON.stringify(controlsResponse(history), null, 2)}\n`,
    "utf8",
  );
  console.log(
    `wrote ${out}: ${history.days.length} day(s), ${history.streak} clean in a row`,
  );
  return 0;
}

async function compactCommand(args: string[]): Promise<number> {
  const file = flagValue(args, "--file") ?? path.join("data", CONTROL_HISTORY_FILE);
  const retentionDays = Number(
    flagValue(args, "--retention-days") ?? DEFAULT_RETENTION_DAYS,
  );
  const nowValue = flagValue(args, "--now");
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    console.log(`no control log at ${file}; nothing to compact`);
    return 0;
  }
  const lines = text.split("\n").filter((line) => line.trim().length > 0).length;
  const result = compactControlLog(text, {
    retentionDays,
    ...(nowValue ? { now: new Date(nowValue) } : {}),
  });
  await writeFile(file, result.text, "utf8");
  console.log(
    `compacted ${file}: ${result.kept} raw result(s) kept, ` +
      `${result.summarized} month(s) archived, ${lines} line(s) before`,
  );
  return 0;
}

export async function main(argv: string[]): Promise<number> {
  const [command, ...args] = argv;
  if (command === "plan") return planCommand(args);
  if (command === "report") return reportCommand(args);
  if (command === "canary") return canaryCommand(args);
  if (command === "publish") return publishCommand(args);
  if (command === "status") return statusCommand(args);
  if (command === "compact") return compactCommand(args);
  if (command === "fixture") return fixtureCommand(args);
  if (command === "gate") return gateCommand(args);
  console.error(
    "usage: cli.ts <plan|report|canary|publish|status|compact|gate|fixture> [options]",
  );
  return 2;
}

const invoked = process.argv[1] ?? "";
if (/cli\.(?:ts|js|mts|mjs)$/.test(invoked)) {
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
