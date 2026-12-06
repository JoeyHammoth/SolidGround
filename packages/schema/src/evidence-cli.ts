import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import {
  attestationEvidenceUrls,
  checkEvidenceUrls,
  type EvidenceCheck,
} from "./attestations.js";
import { validateRegistryEntry } from "./validate.js";

/**
 * A deliberate, networked companion to `pnpm validate`. Schema and host rules
 * are static and run in the main gate; this script only asks whether the links a
 * maintainer cites still resolve. It runs over the registry, so the same command
 * works locally and in CI, and it exits before any request when there are no
 * attestations.
 */

async function yamlFiles(target: string): Promise<string[]> {
  const info = await stat(target);
  if (info.isFile()) return target.endsWith(".yml") || target.endsWith(".yaml") ? [target] : [];
  const files: string[] = [];
  for (const entry of (await readdir(target, { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) files.push(...(await yamlFiles(full)));
    else if (entry.name.endsWith(".yml") || entry.name.endsWith(".yaml")) files.push(full);
  }
  return files;
}

function print(check: EvidenceCheck): void {
  const label = check.verdict === "ok" ? "ok  " : check.verdict === "warn" ? "warn" : "fail";
  console.log(`${label} ${check.url} — ${check.detail}`);
}

const targets = process.argv.slice(2);
if (targets.length === 0) targets.push("registry");

const problems: string[] = [];
const urls: string[] = [];
for (const target of targets) {
  for (const file of await yamlFiles(target)) {
    const parsed: unknown = parseYaml(await readFile(file, "utf8"));
    // `registry/` also holds configuration YAML that is not a package entry;
    // only entries with an attestations list are this script's business.
    if (typeof parsed !== "object" || parsed === null || !("attestations" in parsed)) continue;
    for (const problem of validateRegistryEntry(parsed)) problems.push(`${file}: ${problem}`);
    urls.push(...attestationEvidenceUrls(parsed));
  }
}

if (problems.length > 0) {
  console.error("attestations are invalid; no links were checked");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

if (urls.length === 0) {
  console.log("no attestation evidence links to check");
  process.exit(0);
}

const checks = await checkEvidenceUrls(urls);
checks.forEach(print);
const failed = checks.filter((check) => check.verdict === "fail").length;
const warned = checks.filter((check) => check.verdict === "warn").length;
console.log(
  `${checks.length} evidence link(s): ${checks.length - failed - warned} reachable, ` +
    `${warned} warning(s), ${failed} failure(s)`,
);
process.exit(failed === 0 ? 0 : 1);
