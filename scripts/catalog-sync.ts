#!/usr/bin/env node
import { execFile } from "node:child_process";
import { access, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import type { CoverageCatalog } from "../packages/schema/src/catalog.js";
import {
  ECOSYSTEM_SOURCE,
  applyResolutions,
  avoidDuplicateCatalogPackages,
  catalogDrift,
  hasDrift,
  mergeCatalog,
  nextCatalogVersion,
  parseEcosystemHtml,
  plausibilityProblem,
  proposeRegistryEntry,
  renderReport,
  resolveProject,
  withProposedTracked,
  type ProjectResolution,
  type RegistryProposal,
} from "./lib/ecosystem.js";

/**
 * Compare the official Solid ecosystem page with registry/catalog.yml.
 *
 * The sync proposes work; it never promotes a project on its own. New page
 * projects are resolved to npm packages only when the name or repository
 * matches exactly, and the result is written to a review branch by CI. A human
 * still merges the change, which is what keeps the catalogue a scope ledger
 * rather than an unreviewed feed.
 */

const CATALOG = path.resolve("registry/catalog.yml");
const REGISTRY = path.resolve("registry/packages");

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return value ?? fallback;
}

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function readCatalog(): Promise<CoverageCatalog> {
  return parseYaml(await readFile(CATALOG, "utf8")) as CoverageCatalog;
}

async function readRegistryNames(): Promise<Set<string>> {
  const names = new Set<string>();
  const files = await readdir(REGISTRY).catch(() => [] as string[]);
  for (const file of files) {
    if (!file.endsWith(".yml") && !file.endsWith(".yaml")) continue;
    const parsed = parseYaml(await readFile(path.join(REGISTRY, file), "utf8")) as {
      name?: unknown;
    };
    if (typeof parsed?.name === "string") names.add(parsed.name);
  }
  return names;
}

const execFileAsync = promisify(execFile);

const BROWSER_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/**
 * The page filters automated clients. Two attempts, most polite first, because
 * a plain refusal of the bot user agent is worth retrying before reaching for
 * another client.
 */
export const PAGE_HEADERS: ReadonlyArray<Record<string, string>> = [
  {
    "user-agent":
      "solid-ground-catalog-sync/0.1 (+https://github.com/JoeyHammoth/SolidGround; ecosystem coverage sync)",
    accept: "text/html",
  },
  {
    "user-agent": BROWSER_UA,
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    "cache-control": "no-cache",
    "upgrade-insecure-requests": "1",
  },
];

const PAGE_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

/**
 * The last resort when `fetch` is refused. The site's bot filter answers 403 to
 * Node's TLS fingerprint from a GitHub runner's address while serving the same
 * page, at the same moment and behind the same user agent, to curl — so no
 * header can fix it and the request has to come from a different client.
 */
export async function curlHtml(url: string): Promise<string> {
  const { stdout } = await execFileAsync(
    "curl",
    [
      "-sS",
      "--fail",
      "--max-time",
      "30",
      "-A",
      BROWSER_UA,
      "-H",
      `accept: ${PAGE_ACCEPT}`,
      "-H",
      "accept-language: en-US,en;q=0.9",
      url,
    ],
    { maxBuffer: 16 * 1024 * 1024, timeout: 40_000 },
  );
  return stdout;
}

export interface FetchDependencies {
  fetchImpl?: typeof fetch;
  curl?: (url: string) => Promise<string>;
}

/**
 * A blocked page is a hard error, never an empty document: reading a refusal as
 * "no change" would let the catalog drift silently.
 */
export async function fetchHtml(
  url: string,
  dependencies: FetchDependencies = {},
): Promise<string> {
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const curl = dependencies.curl ?? curlHtml;
  let last = "no attempt";
  let retryable = true;

  for (const [index, headers] of PAGE_HEADERS.entries()) {
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30_000) });
    if (response.ok) return page(await response.text(), url);
    last = `returned ${response.status}`;
    retryable = response.status === 403 || response.status === 429;
    if (!retryable || index === PAGE_HEADERS.length - 1) break;
  }

  if (retryable) {
    try {
      return page(await curl(url), url);
    } catch (error) {
      last = `${last}, and the curl fallback failed (${(error as Error).message})`;
    }
  }

  throw new Error(
    `${url} ${last}; the page refuses automated requests from this network — fetch it in a browser and rerun with --html <file>`,
  );
}

function page(html: string, url: string): string {
  if (!html.includes("ecosystem")) throw new Error(`${url} did not return the ecosystem page`);
  return html;
}

async function fileExists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function utcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function main(): Promise<void> {
  const catalog = await readCatalog();
  const htmlPath = arg("html", "");
  const html = htmlPath
    ? await readFile(path.resolve(htmlPath), "utf8")
    : await fetchHtml(arg("url", ECOSYSTEM_SOURCE));
  const projects = parseEcosystemHtml(html);

  const drift = catalogDrift(catalog, projects);
  const problem = plausibilityProblem(projects.length, catalog.entries.length, drift.removed.length);
  if (problem && !flag("allow-large-change")) throw new Error(problem);
  if (problem) console.warn(`catalog:sync: ${problem}; continuing because --allow-large-change was passed`);

  if (!hasDrift(drift)) {
    console.log(
      `catalog:sync: no change across ${drift.pageProjects} page projects (${drift.pageCards} cards)`,
    );
    const reportPath = arg("report", "");
    if (reportPath) {
      await writeFile(path.resolve(reportPath), renderReport(drift, new Map(), []));
    }
    return;
  }

  console.log(
    `catalog:sync: ${drift.added.length} added, ${drift.removed.length} removed, ${drift.changed.length} changed`,
  );

  const registryNames = await readRegistryNames();
  const resolutions = new Map<string, ProjectResolution>();
  if (!flag("no-resolve")) {
    for (const project of drift.added) {
      const resolution = await resolveProject(project, { registryNames, delayMs: 150 });
      resolutions.set(project.url, resolution);
      console.log(
        `catalog:sync: ${project.title} -> ${resolution.packageName ?? "unresolved"} (${resolution.disposition})`,
      );
    }
  }

  const now = new Date();
  const merged = mergeCatalog(catalog, projects, {
    version: nextCatalogVersion(catalog.version, now),
    retrievedAt: utcDate(now),
  });
  const resolved = avoidDuplicateCatalogPackages(catalog, resolutions);
  const proposals: RegistryProposal[] = [];
  for (const project of drift.added) {
    const resolution = resolved.get(project.url);
    if (!resolution) continue;
    const proposal = proposeRegistryEntry(project, resolution);
    if (!proposal) continue;
    if (registryNames.has(proposal.name) || (await fileExists(path.join(REGISTRY, proposal.file)))) {
      console.log(`catalog:sync: registry entry for ${proposal.name} already exists; skipping`);
      continue;
    }
    proposals.push(proposal);
  }

  // Only a run that actually writes the registry files may mark those rows
  // tracked; otherwise the catalog would point at files that do not exist.
  const writesRegistry = flag("write") && flag("write-registry");
  const effective = writesRegistry ? withProposedTracked(resolved, proposals) : resolved;
  const next = applyResolutions(merged, effective);
  const report = renderReport(drift, effective, proposals);
  const reportPath = arg("report", "");
  if (reportPath) await writeFile(path.resolve(reportPath), report);
  else process.stdout.write(`\n${report}`);

  if (!flag("write")) {
    console.error("catalog:sync: changes detected; rerun with --write to update the catalog");
    process.exit(1);
  }

  if (writesRegistry) {
    for (const proposal of proposals) {
      await writeFile(path.join(REGISTRY, proposal.file), stringifyYaml(proposal.data, { lineWidth: 0 }));
      console.log(`catalog:sync: wrote registry/packages/${proposal.file}`);
    }
  }

  await writeFile(CATALOG, stringifyYaml(next, { lineWidth: 0 }));
  console.log(`catalog:sync: wrote ${CATALOG} (version ${next.version})`);
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (entry && import.meta.url === entry) {
  try {
    await main();
  } catch (error) {
    console.error(`catalog:sync: ${(error as Error).message}`);
    process.exit(1);
  }
}
