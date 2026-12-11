#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import {
  DISPOSITIONS,
  catalogCounts,
  catalogProblems,
  type CoverageCatalog,
  type RegistryPackage,
} from "../packages/schema/src/catalog.js";

/**
 * Validate the coverage catalog: the 156 projects on the official Solid
 * ecosystem page, each with one disposition, reconciled with the registry.
 * Scope is not evidence, so this check never fetches anything.
 */

const CATALOG = path.resolve("registry/catalog.yml");
const REGISTRY = path.resolve("registry/packages");

const files = (await readdir(REGISTRY).catch(() => [] as string[]))
  .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
  .sort();
const registry: RegistryPackage[] = [];
for (const file of files) {
  const parsed = parseYaml(await readFile(path.join(REGISTRY, file), "utf8")) as {
    name?: string;
    family?: string | null;
  };
  if (parsed?.name) registry.push({ name: parsed.name, family: parsed.family ?? null });
}

let parsed: unknown;
try {
  parsed = parseYaml(await readFile(CATALOG, "utf8"));
} catch (error) {
  console.error(`catalog: ${CATALOG} is unreadable (${(error as Error).message})`);
  process.exit(1);
}

const problems = catalogProblems(parsed, registry);
if (problems.length > 0) {
  for (const message of problems) console.error(`  - ${message}`);
  const count = (parsed as { entries?: unknown[] })?.entries?.length ?? 0;
  console.error(`\ncatalog: ${problems.length} problem(s) in ${count} project(s).`);
  process.exit(1);
}

const catalog = parsed as CoverageCatalog;
const counts = catalogCounts(catalog.entries);
const summary = DISPOSITIONS.map((disposition) => `${counts[disposition]} ${disposition}`).join(", ");
console.log(`catalog: ${catalog.entries.length} projects (${summary}); ${registry.length} registry packages covered.`);
