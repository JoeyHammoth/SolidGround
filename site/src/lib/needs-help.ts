import type { PackageRecord } from "@solid-ground/schema";

/**
 * The needs-help view is about work a contributor can pick up: packages with no
 * Solid 2 support yet, ordered by weekly downloads so the largest blast radius
 * comes first. Downloads order the list; they never rank quality.
 */
export function needsHelpRows(records: readonly PackageRecord[]): PackageRecord[] {
  return records
    .filter((record) => record.status === "blocked" || record.status === "in-progress")
    .sort(
      (a, b) =>
        (b.downloadsWeekly ?? 0) - (a.downloadsWeekly ?? 0) ||
        a.name.localeCompare(b.name),
    );
}
