import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { attestationEvidenceUrls } from "./attestations.js";
import {
  parseActionsRunUrl,
  verifyAttestationRuns,
  type RunCheck,
} from "./attestation-runs.js";
import { validateRegistryEntry } from "./validate.js";

/**
 * Networked companion to `pnpm evidence:check`: the latter asks whether a link
 * answers, this asks whether the cited GitHub Actions run is real, belongs to
 * the repository in the link and finished successfully. It is deliberately not
 * part of the offline gate.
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

function print(check: RunCheck): void {
  const label = check.verdict === "ok" ? "ok  " : check.verdict === "warn" ? "warn" : "fail";
  console.log(`${label} ${check.url} — ${check.detail}`);
}

const args = process.argv.slice(2);
const json = args.includes("--json");
const targets = args.filter((arg) => !arg.startsWith("--"));
if (targets.length === 0) targets.push("registry");

const problems: string[] = [];
const runUrls: string[] = [];
let otherLinks = 0;
for (const target of targets) {
  for (const file of await yamlFiles(target)) {
    const parsed: unknown = parseYaml(await readFile(file, "utf8"));
    if (typeof parsed !== "object" || parsed === null || !("attestations" in parsed)) continue;
    for (const problem of validateRegistryEntry(parsed)) problems.push(`${file}: ${problem}`);
    for (const url of attestationEvidenceUrls(parsed)) {
      if (parseActionsRunUrl(url)) runUrls.push(url);
      else otherLinks += 1;
    }
  }
}

if (problems.length > 0) {
  console.error("attestations are invalid; no runs were checked");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

if (runUrls.length === 0) {
  console.log("no GitHub Actions run evidence to verify");
  process.exit(0);
}

const checks = await verifyAttestationRuns(runUrls, {
  token: process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? null,
});

if (json) {
  console.log(JSON.stringify({ checks, skipped: otherLinks }, null, 2));
} else {
  checks.forEach(print);
  const failed = checks.filter((check) => check.verdict === "fail").length;
  const warned = checks.filter((check) => check.verdict === "warn").length;
  console.log(
    `${checks.length} run(s): ${checks.length - failed - warned} verified, ` +
      `${warned} warning(s), ${failed} failure(s)` +
      (otherLinks > 0 ? `; ${otherLinks} non-run link(s) skipped` : ""),
  );
}
process.exit(checks.some((check) => check.verdict === "fail") ? 1 : 0);
