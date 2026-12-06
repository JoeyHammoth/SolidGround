import { readFile } from "node:fs/promises";
import type { SmokeResult } from "@solid-ground/schema";
import { checkControls, controlFailures, isControlResult } from "./controls.js";

/**
 * The audit trail of the matrix. Phase 0 gates every later phase on two weeks
 * of clean control runs, so the runs themselves have to be readable rather than
 * living only in a seven-day CI artifact.
 */

export interface ControlDay {
  /** UTC calendar day, `YYYY-MM-DD`. */
  day: string;
  clean: boolean;
  /** Human-readable control failures for the last batch of that day. */
  failures: string[];
  /** Control results recorded that day, across batches. */
  runs: number;
  /** The newest control result timestamp for that day. */
  at: string;
}

export interface ControlHistory {
  days: ControlDay[];
  /** Clean days, counting back from the newest recorded day. */
  streak: number;
  lastRun: string | null;
  /** The gate the design document sets for promoting past phase 0. */
  auditMet: boolean;
}

export const AUDIT_DAYS = 14;
export const DEFAULT_RETENTION_DAYS = 180;

/**
 * Where the published response schemas live. A `$schema` value has to resolve
 * to JSON, so this is the raw file rather than a GitHub blob page; see ADR 0006.
 */
export const SCHEMA_BASE =
  "https://raw.githubusercontent.com/JoeyHammoth/SolidGround/main/packages/schema/schemas";
export const CONTROLS_SCHEMA_URL = `${SCHEMA_BASE}/controls.schema.json`;
const DAY_MS = 86_400_000;

/**
 * How old a recorded deployed-API check may be and still describe a recorder
 * that is running. The `live API` job runs nightly, so a record from the
 * previous run is normal; the two extra hours keep a delayed schedule from
 * failing the check before the next run has a chance to write.
 */
export const API_CHECK_MAX_AGE_HOURS = 26;

/**
 * How old a canary channel or cell may be and still describe the current
 * prerelease. The Canary workflow runs daily and keeps the previous result when
 * an artifact is missing, so two missed days is the point where an old cell
 * stops meaning "this still passes" and starts meaning "nothing has run".
 */
export const CANARY_MAX_AGE_HOURS = 48;

/**
 * True when a canary timestamp is older than two days. Null means the channel
 * has never run, which is a different state from stale and is not flagged here.
 */
export function canaryStale(
  at: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!at) return false;
  const time = Date.parse(at);
  if (Number.isNaN(time)) return false;
  return now - time > CANARY_MAX_AGE_HOURS * 3_600_000;
}

/** True when a record exists and is too old to prove the recorder still writes. */
export function apiCheckStale(
  checkedAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!checkedAt) return false;
  const time = Date.parse(checkedAt);
  if (Number.isNaN(time)) return false;
  return now - time > API_CHECK_MAX_AGE_HOURS * 3_600_000;
}

/** The gate facts a monitor needs, independent of how they are printed. */
export interface GateState {
  streak: number;
  required: number;
  remaining: number;
  ready: boolean;
  lastRun: string | null;
}

export function gateState(history: ControlHistory): GateState {
  return {
    streak: history.streak,
    required: AUDIT_DAYS,
    remaining: Math.max(0, AUDIT_DAYS - history.streak),
    ready: history.auditMet,
    lastRun: history.lastRun,
  };
}

function dayOf(at: string): string | null {
  const time = new Date(at);
  if (Number.isNaN(time.getTime())) return null;
  return time.toISOString().slice(0, 10);
}

/**
 * Group control results by UTC day and judge each day against the control
 * expectations. One failed batch marks the day: the audit is about whether the
 * harness can be trusted, and a single wrong verdict says it cannot.
 */
export function summarizeControls(results: SmokeResult[]): ControlHistory {
  const controlResults = results.filter((result) => isControlResult(result));
  const byDay = new Map<string, SmokeResult[]>();
  for (const result of controlResults) {
    const day = dayOf(result.at);
    if (day === null) continue;
    const bucket = byDay.get(day) ?? [];
    bucket.push(result);
    byDay.set(day, bucket);
  }

  const days: ControlDay[] = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, bucket]) => {
      // Every result is judged on its own: a good retry later the same day does
      // not excuse a wrong verdict earlier in it. The batch check adds a failure
      // for a control that did not run at all, so a day is only clean when the
      // full set answered correctly.
      const failures = [
        ...new Set([...checkControls(bucket), ...bucket.flatMap(controlFailures)]),
      ];
      const at = bucket
        .map((result) => result.at)
        .sort()
        .at(-1) as string;
      return { day, clean: failures.length === 0, failures, runs: bucket.length, at };
    });

  let streak = 0;
  for (let index = days.length - 1; index >= 0; index -= 1) {
    if (!(days[index] as ControlDay).clean) break;
    streak += 1;
  }

  return {
    days,
    streak,
    lastRun: days.length > 0 ? (days.at(-1) as ControlDay).at : null,
    auditMet: streak >= AUDIT_DAYS,
  };
}

/** The fields the log needs; the site and the CLI use the same guard. */
function isResult(value: unknown): value is SmokeResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Record<string, unknown>;
  const smoke = result["smoke"] as Record<string, unknown> | undefined;
  return (
    typeof result["name"] === "string" &&
    typeof result["at"] === "string" &&
    typeof smoke === "object" &&
    smoke !== null &&
    ["import", "build", "types"].every(
      (step) => smoke[step] === null || typeof smoke[step] === "boolean",
    )
  );
}

/**
 * One archived month in the control log. Raw results older than the retention
 * window are replaced by these, so the file stays bounded while the audit still
 * remembers that the month happened and how much of it was clean.
 */
export interface ControlSummary {
  schemaVersion: 1;
  kind: "control-summary";
  /** `YYYY-MM`. */
  month: string;
  days: number;
  cleanDays: number;
  results: number;
}

export function isControlSummary(value: unknown): value is ControlSummary {
  if (typeof value !== "object" || value === null) return false;
  const summary = value as Record<string, unknown>;
  return (
    summary["kind"] === "control-summary" &&
    typeof summary["month"] === "string" &&
    typeof summary["days"] === "number" &&
    typeof summary["cleanDays"] === "number" &&
    typeof summary["results"] === "number"
  );
}

export interface ControlLog {
  results: SmokeResult[];
  summaries: ControlSummary[];
}

/** Parse the append-only log; a damaged line is skipped, not fatal. */
export function parseControlLog(text: string): ControlLog {
  const results: SmokeResult[] = [];
  const summaries: ControlSummary[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (isResult(parsed)) results.push(parsed);
      else if (isControlSummary(parsed)) summaries.push(parsed);
    } catch {
      // Ignore a truncated or hand-edited line.
    }
  }
  return { results, summaries };
}

export function parseControlHistory(text: string): SmokeResult[] {
  return parseControlLog(text).results;
}

/** Read the append-only control log; a missing file is an empty history. */
export async function readControlLog(file: string): Promise<ControlLog> {
  try {
    return parseControlLog(await readFile(file, "utf8"));
  } catch {
    return { results: [], summaries: [] };
  }
}

export async function readControlHistory(file: string): Promise<SmokeResult[]> {
  return (await readControlLog(file)).results;
}

/**
 * Bound the log: keep `retentionDays` of raw control results and replace the
 * rest with one summary per month. A month is summarized only once, because a
 * later run cannot move a result back out of the archived window.
 */
export function compactControlLog(
  text: string,
  options: { retentionDays: number; now?: Date },
): { text: string; kept: number; summarized: number } {
  const now = options.now ?? new Date();
  const cutoff = now.getTime() - options.retentionDays * DAY_MS;
  const { results, summaries } = parseControlLog(text);
  const byMonth = new Map(summaries.map((summary) => [summary.month, summary]));
  const kept: SmokeResult[] = [];
  const archived = new Map<string, SmokeResult[]>();

  for (const result of results) {
    const time = new Date(result.at).getTime();
    if (Number.isNaN(time) || time >= cutoff) {
      kept.push(result);
      continue;
    }
    const month = result.at.slice(0, 7);
    archived.set(month, [...(archived.get(month) ?? []), result]);
  }

  let summarized = 0;
  for (const [month, monthResults] of archived) {
    if (byMonth.has(month)) continue;
    const history = summarizeControls(monthResults);
    byMonth.set(month, {
      schemaVersion: 1,
      kind: "control-summary",
      month,
      days: history.days.length,
      cleanDays: history.days.filter((day) => day.clean).length,
      results: monthResults.length,
    });
    summarized += 1;
  }

  const lines = [
    ...[...byMonth.values()]
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((summary) => JSON.stringify(summary)),
    ...kept
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((result) => JSON.stringify(result)),
  ];
  return {
    text: lines.length > 0 ? `${lines.join("\n")}\n` : "",
    kept: kept.length,
    summarized,
  };
}

export interface ControlFailureGroup {
  subject: string;
  details: string[];
}

/**
 * Control failures arrive as `control-id: detail`. Grouping by the prefix keeps
 * a repeated fixture id from appearing on every line while preserving the order
 * the harness reported. The site and the CLI render the same groups.
 */
export function groupControlFailures(
  failures: readonly string[],
): ControlFailureGroup[] {
  const groups = new Map<string, string[]>();
  for (const failure of failures) {
    const separator = failure.indexOf(":");
    const subject = separator === -1 ? "control" : failure.slice(0, separator).trim();
    const detail = separator === -1 ? failure : failure.slice(separator + 1).trim();
    groups.set(subject, [...(groups.get(subject) ?? []), detail]);
  }
  return [...groups].map(([subject, details]) => ({ subject, details }));
}

/** One day as a consumer reads it: counts plus the grouped reasons. */
export interface ControlDayResponse {
  day: string;
  clean: boolean;
  runs: number;
  at: string;
  failures: number;
  groups: ControlFailureGroup[];
}

export interface ControlsResponse {
  $schema: string;
  schemaVersion: 1;
  streak: number;
  required: number;
  remaining: number;
  auditMet: boolean;
  lastRun: string | null;
  days: ControlDayResponse[];
}

/**
 * The `/api/v1/controls.json` body. The endpoint and the fixture writer both
 * call this, so the recorded answer cannot drift from the served one.
 */
export function controlsResponse(
  history: ControlHistory,
  schemaUrl: string = CONTROLS_SCHEMA_URL,
): ControlsResponse {
  const gate = gateState(history);
  return {
    $schema: schemaUrl,
    schemaVersion: 1,
    streak: gate.streak,
    required: gate.required,
    remaining: gate.remaining,
    auditMet: gate.ready,
    lastRun: gate.lastRun,
    days: history.days.map((day) => ({
      day: day.day,
      clean: day.clean,
      runs: day.runs,
      at: day.at,
      failures: day.failures.length,
      groups: groupControlFailures(day.failures),
    })),
  };
}

/** One line per day, newest last, for the CLI. */
export function describeControls(
  history: ControlHistory,
  limit = 14,
  summaries: ControlSummary[] = [],
): string[] {
  const lines = history.days.slice(-limit).map((day) => {
    const label = day.clean ? "clean" : "FAIL ";
    return `${label} ${day.day}  ${day.runs} control result(s) at ${day.at.slice(11, 19)}Z`;
  });
  for (const summary of summaries) {
    lines.push(
      `archived ${summary.month}  ${summary.days} day(s), ${summary.cleanDays} clean, ` +
        `${summary.results} result(s)`,
    );
  }
  const gate = history.auditMet ? "met" : "not met";
  lines.push(
    `${history.days.length} control day(s) on record; ${history.streak} clean in a row; ` +
      `last run ${history.lastRun ?? "never"}; two-week audit gate ${gate}`,
  );
  return lines;
}
