import type { CanaryFile, SmokeResult } from "@solid-ground/schema";

/**
 * The canary channel is the newest `next`-channel result per package. It is
 * built from a batch, so a package that failed to produce a result this run
 * keeps the last one it had — a missing artifact must not look like a pass or
 * erase a real failure. Nothing here reads the stable channel.
 */
export function buildCanary(
  results: SmokeResult[],
  options: { next: string | null; now?: Date },
): CanaryFile {
  const latest = new Map<string, SmokeResult>();
  for (const result of results) {
    if (result.channel !== "next") continue;
    const previous = latest.get(result.name);
    if (!previous || previous.at <= result.at) latest.set(result.name, result);
  }
  return {
    schemaVersion: 1,
    channel: "next",
    generatedAt: (options.now ?? new Date()).toISOString(),
    solid: options.next,
    results: [...latest.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
