import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
// Import the pure catalog module directly: the schema index also exports the
// Ajv validators, and those read JSON schema files at runtime, which the
// prerender bundle cannot resolve. Types come from the same module.
import {
  catalogCounts,
  type CatalogDisposition,
  type CatalogEntry,
  type CoverageCatalog,
} from "@solid-ground/schema/catalog";

/**
 * The coverage catalog is scope, not evidence. The ecosystem page reads it
 * straight from the registry so the site and `pnpm catalog:check` can never
 * disagree about which projects exist or what is tracked.
 *
 * Astro runs the build from `site/`, but the registry lives at the repository
 * root. Accept the checkout root too, so a build started from either directory
 * resolves the same file.
 */
function resolveCatalogPath(): string {
  const candidates = [
    process.env.CATALOG_FILE,
    path.resolve(process.cwd(), "registry", "catalog.yml"),
    path.resolve(process.cwd(), "..", "registry", "catalog.yml"),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    `No coverage catalog found. Looked in:\n${candidates.map((candidate) => `  - ${candidate}`).join("\n")}`,
  );
}

export const catalogPath = resolveCatalogPath();
export const catalog = parse(readFileSync(catalogPath, "utf8")) as CoverageCatalog;
export const catalogEntries: CatalogEntry[] = catalog.entries;
export const catalogCountsByDisposition = catalogCounts(catalogEntries);

export const CATALOG_DISPOSITION_LABELS: Record<CatalogDisposition, string> = {
  tracked: "Tracked",
  candidate: "Candidate",
  "catalog-only": "Catalog only",
  "out-of-scope": "Out of scope",
  superseded: "Superseded",
};

export interface CatalogGroup {
  category: string;
  entries: CatalogEntry[];
}

/**
 * The page files a project under every category it belongs to, so one project
 * can appear in several groups. Keep first-seen category order and sort each
 * group by title; both make the rendered page stable between builds.
 */
export function catalogGroups(entries: CatalogEntry[] = catalogEntries): CatalogGroup[] {
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of entries) {
    for (const category of entry.pageCategories) {
      const list = groups.get(category) ?? [];
      list.push(entry);
      groups.set(category, list);
    }
  }
  return [...groups.entries()]
    .map(([category, list]) => ({
      category,
      entries: [...list].sort((a, b) => a.title.localeCompare(b.title)),
    }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

/** The package page's slug: the `/` in a scoped name becomes `__`. */
export function packageSlug(name: string): string {
  return name.replace(/\//g, "__");
}
