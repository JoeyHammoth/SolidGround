import semver from "semver";
import type { PackageRecord, SmokeChannel, SmokeResult, SolidState } from "@solid-ground/schema";
import { isFresh } from "./report.js";

/** Where the cell's package comes from: the registry, or a local fixture. */
export type CellSource = { kind: "registry" } | { kind: "path"; path: string };

export interface SmokeSteps {
  import: boolean;
  build: boolean;
  types: boolean;
}

export interface SmokeCell {
  name: string;
  version: string;
  /** The `solid-js` version installed for the cell. */
  solid: string;
  channel: SmokeChannel;
}

export interface PlanOptions {
  records: PackageRecord[];
  solid: SolidState;
  /** Results already published, used to skip cells that are still fresh. */
  known?: SmokeResult[];
  /** A cell newer than this many days is not planned again. */
  staleAfterDays?: number;
  /** Re-test every cell, ignoring what is known. */
  force?: boolean;
  /** Adds the `next` channel when Solid publishes a prerelease. */
  includeNext?: boolean;
  /** Restrict the batch to one channel, e.g. the canary's `next`. */
  channel?: SmokeChannel;
  now?: Date;
  /** Hard cap per batch, so one run cannot grow without bound. */
  maxCells?: number;
  /**
   * Run only one slice of the plan. Packages are assigned by a stable hash of
   * their name, so the same package lands in the same shard on every run and
   * the shards together cover the plan exactly once.
   */
  shard?: { index: number; count: number };
}

export const DEFAULT_MAX_CELLS = 20;
export const DEFAULT_STALE_AFTER_DAYS = 7;

/** GitHub rejects a matrix with more than 256 jobs; a plan never exceeds it. */
export const MAX_CELLS_PER_RUN = 256;

/**
 * FNV-1a over the package name. It is small, dependency-free and stable across
 * runs, which is all a shard key needs: the point is that a package does not
 * move between shards when an unrelated package is added or removed.
 */
export function shardOf(name: string, count: number): number {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error("shard count must be a positive integer");
  }
  let hash = 0x811c9dc5;
  for (let index = 0; index < name.length; index += 1) {
    hash ^= name.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % count;
}

/**
 * A `next` tag is only a canary when it is ahead of the stable line. npm keeps
 * a stale prerelease on `next` after a stable release (2.0.0-rc.23 next to
 * 2.0.4 is real), and testing that would report prerelease failures as news
 * about the future. An unparseable version is not trusted either.
 */
export function nextIsAhead(next: string | null, stable: string): boolean {
  if (!next) return false;
  const nextVersion = semver.valid(next);
  const stableVersion = semver.valid(stable);
  if (!nextVersion || !stableVersion) return false;
  return semver.gt(nextVersion, stableVersion);
}

/** Stable identity for a cell, and the key used to look up a known result. */
export function cellId(cell: Pick<SmokeCell, "name" | "version" | "solid">): string {
  return `${cell.name}@${cell.version}~${cell.solid}`;
}

/** A filesystem-safe identity, used as the CI artifact name. */
export function artifactId(cell: Pick<SmokeCell, "name" | "version" | "solid">): string {
  return cellId(cell)
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[^a-zA-Z0-9]+/, "")
    .slice(0, 120);
}

/** The ranking inputs for one record in the nightly rotation. */
export interface RotationEntry {
  name: string;
  downloadsWeekly: number | null;
  /** The newest result for the package, across versions and channels. */
  lastTestedAt: string | null;
}

/**
 * Rotation order: never tested first, then the longest wait since a test, then
 * the most-downloaded package, then the name. Without the first rule a package
 * with no result would starve behind fresh high-download ones; without the
 * second, a stale low-download package would never come up. A null download
 * figure sorts last because it is missing evidence, not zero use.
 */
export function compareRotation(a: RotationEntry, b: RotationEntry): number {
  if ((a.lastTestedAt === null) !== (b.lastTestedAt === null)) {
    return a.lastTestedAt === null ? -1 : 1;
  }
  if (a.lastTestedAt !== null && b.lastTestedAt !== null) {
    const at = Date.parse(a.lastTestedAt);
    const bt = Date.parse(b.lastTestedAt);
    // An unparseable timestamp is treated as the oldest test, so a bad record
    // fails safe into being retested rather than parked forever.
    if (Number.isNaN(at) !== Number.isNaN(bt)) return Number.isNaN(at) ? -1 : 1;
    if (!Number.isNaN(at) && at !== bt) return at - bt;
  }
  const downloads = (b.downloadsWeekly ?? -1) - (a.downloadsWeekly ?? -1);
  if (downloads !== 0) return downloads;
  return a.name.localeCompare(b.name);
}

/**
 * Choose the cells worth running. Pure: it reads only its arguments.
 *
 * A record is only planned when it has a `recommendedVersion`, because that is
 * the version a fold would apply to — testing anything else produces a result
 * with nowhere to go. Fresh results are skipped unless `force` is set, and the
 * batch stops at `maxCells` so the matrix rotates instead of growing.
 *
 * Records are visited in `compareRotation` order, so a truncated batch is the
 * least recently covered packages rather than an alphabetical prefix.
 */
export function planBatch(options: PlanOptions): SmokeCell[] {
  const now = options.now ?? new Date();
  const staleAfterDays = options.staleAfterDays ?? DEFAULT_STALE_AFTER_DAYS;
  const requested = Number.isFinite(options.maxCells)
    ? Math.floor(options.maxCells as number)
    : DEFAULT_MAX_CELLS;
  const maxCells = Math.min(Math.max(0, requested), MAX_CELLS_PER_RUN);
  const shard = options.shard;
  if (
    shard &&
    (!Number.isInteger(shard.count) ||
      shard.count < 1 ||
      !Number.isInteger(shard.index) ||
      shard.index < 0 ||
      shard.index >= shard.count)
  ) {
    throw new Error("shard index must be an integer in [0, count)");
  }

  const fresh = new Set<string>();
  if (!options.force) {
    for (const result of options.known ?? []) {
      if (isFresh(result.at, now, staleAfterDays)) fresh.add(cellId(result));
    }
  }

  const cells: SmokeCell[] = [];
  const lastTested = new Map<string, string>();
  for (const result of options.known ?? []) {
    const previous = lastTested.get(result.name);
    if (previous === undefined || Date.parse(result.at) > Date.parse(previous)) {
      lastTested.set(result.name, result.at);
    }
  }
  const records = options.records
    .map((record) => ({
      record,
      entry: {
        name: record.name,
        downloadsWeekly: record.downloadsWeekly ?? null,
        lastTestedAt: lastTested.get(record.name) ?? null,
      },
    }))
    .sort((a, b) => compareRotation(a.entry, b.entry))
    .map(({ record }) => record);
  for (const record of records) {
    const version = record.recommendedVersion;
    if (version === null) continue;
    if (shard && shardOf(record.name, shard.count) !== shard.index) continue;

    let candidates: SmokeCell[] = [
      {
        name: record.name,
        version,
        solid: options.solid.stable2,
        channel: "stable",
      },
    ];
    const next = options.solid.next;
    if (
      options.includeNext !== false &&
      next !== null &&
      nextIsAhead(next, options.solid.stable2)
    ) {
      candidates.push({
        name: record.name,
        version,
        solid: next,
        channel: "next",
      });
    }
    if (options.channel) {
      candidates = candidates.filter((cell) => cell.channel === options.channel);
    }

    for (const cell of candidates) {
      if (fresh.has(cellId(cell))) continue;
      if (cells.length >= maxCells) return cells;
      cells.push(cell);
    }
  }
  return cells;
}
