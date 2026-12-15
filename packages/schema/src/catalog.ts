/**
 * The coverage catalog is scope, not evidence: one disposition per project on
 * the official Solid ecosystem page. These checks are pure so CI and unit tests
 * agree, and so no network access can influence the answer.
 */

export const CATALOG_SOURCE = "https://www.solidjs.com/ecosystem/";

export const DISPOSITIONS = [
  "tracked",
  "candidate",
  "superseded",
  "out-of-scope",
  "catalog-only",
] as const;

export type CatalogDisposition = (typeof DISPOSITIONS)[number];

export interface CatalogEntry {
  title: string;
  url: string;
  /**
   * Optional working destination when the page's own `url` has rotted.
   * `url` stays the sync key; the site links to `link` instead when present.
   */
  link?: string;
  pageCategories: string[];
  npm: string[];
  disposition: CatalogDisposition;
  family?: string;
  replacement?: string;
  reason?: string;
}

export interface CoverageCatalog {
  version: string;
  source: string;
  retrievedAt: string;
  projects: number;
  counts: Partial<Record<CatalogDisposition, number>>;
  entries: CatalogEntry[];
}

export interface RegistryPackage {
  name: string;
  family: string | null;
}

/**
 * Registry packages that intentionally do not appear on the ecosystem page.
 * Keep this list short and explain each entry; a page project that is tracked
 * must be covered by the catalog instead.
 */
export const UNLISTED = new Map([
  ["@astrojs/solid-js", "framework integration curated outside the Solid page"],
  ["@solidjs/vite-plugin", "the scoped successor; the page still lists vite-plugin-solid"],
  ["@tanstack/solid-db", "npm-only adapter; the page does not list TanStack DB"],
  ["@tanstack/solid-form", "npm-only adapter; the page does not list TanStack Form"],
  ["@tanstack/solid-router", "npm-only adapter; the page does not list TanStack Router"],
  ["@tanstack/solid-start", "npm-only adapter; the page does not list TanStack Start"],
]);

const NAME = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.length > 0);
}

export function catalogCounts(entries: CatalogEntry[]): Record<CatalogDisposition, number> {
  const counts = Object.fromEntries(DISPOSITIONS.map((disposition) => [disposition, 0])) as Record<
    CatalogDisposition,
    number
  >;
  for (const entry of entries) counts[entry.disposition] += 1;
  return counts;
}

/**
 * Every reason the catalog and the registry disagree, or the catalog disagrees
 * with itself. An empty array means the ledger is complete and reconciled.
 */
export function catalogProblems(value: unknown, registry: RegistryPackage[]): string[] {
  const failures: string[] = [];
  const fail = (message: string): void => {
    failures.push(message);
  };

  if (!isRecord(value)) return ["catalog must be an object"];

  if (typeof value["version"] !== "string" || !/^\d{4}\.\d{2}\.\d+$/.test(value["version"])) {
    fail("version must look like YYYY.MM.N");
  }
  if (value["source"] !== CATALOG_SOURCE) {
    fail(`source must be ${CATALOG_SOURCE}`);
  }
  if (typeof value["retrievedAt"] !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value["retrievedAt"])) {
    fail("retrievedAt must be an ISO date");
  }
  if (!Array.isArray(value["entries"])) return [...failures, "entries must be an array"];

  const rawEntries = value["entries"] as unknown[];
  if (value["projects"] !== rawEntries.length) {
    fail(`projects is ${String(value["projects"])}, but there are ${rawEntries.length} entries`);
  }

  const urls = new Set<string>();
  const npmNames = new Set<string>();
  const catalogFamilies = new Set<string>();
  const entries: CatalogEntry[] = [];

  rawEntries.forEach((raw, index) => {
    const label = `entries[${index}]`;
    if (!isRecord(raw)) {
      fail(`${label}: must be an object`);
      return;
    }
    const title = typeof raw["title"] === "string" ? raw["title"] : "";
    if (!title) fail(`${label}: title is missing`);

    const url = typeof raw["url"] === "string" ? raw["url"] : "";
    if (!url.startsWith("https://")) fail(`${label}: url must be an https URL`);
    else if (urls.has(url)) fail(`${label}: duplicate url ${url}`);
    else urls.add(url);

    if (raw["link"] !== undefined) {
      const link = raw["link"];
      if (typeof link !== "string" || !link.startsWith("https://")) {
        fail(`${label}: link must be an https URL`);
      }
    }

    if (!isStringArray(raw["pageCategories"]) || raw["pageCategories"].length === 0) {
      fail(`${label}: pageCategories must be a non-empty string array`);
    }
    if (!isStringArray(raw["npm"])) {
      fail(`${label}: npm must be an array of package names`);
    } else {
      for (const name of raw["npm"]) {
        if (!NAME.test(name)) fail(`${label}: "${name}" is not a valid npm name`);
        if (npmNames.has(name)) fail(`${label}: duplicate npm package ${name}`);
        npmNames.add(name);
      }
    }

    const disposition = raw["disposition"];
    if (!DISPOSITIONS.includes(disposition as CatalogDisposition)) {
      fail(`${label}: disposition must be one of ${DISPOSITIONS.join(", ")}`);
      return;
    }
    const entry = raw as unknown as CatalogEntry;
    entries.push(entry);

    if (typeof raw["family"] === "string" && raw["family"]) catalogFamilies.add(raw["family"]);

    const npm = isStringArray(raw["npm"]) ? raw["npm"] : [];
    if (entry.disposition === "candidate" && npm.length === 0) {
      fail(`${label}: a candidate needs at least one npm package`);
    }
    if (entry.disposition === "tracked") {
      if (npm.length === 0 && !entry.family) {
        fail(`${label}: a tracked entry needs an npm package or a family`);
      }
      for (const name of npm) {
        if (!registry.some((item) => item.name === name)) {
          fail(`${label}: ${name} is marked tracked but has no registry file`);
        }
      }
    }
    if (entry.disposition === "superseded") {
      if (!entry.replacement) fail(`${label}: a superseded entry needs a replacement`);
      else if (!NAME.test(entry.replacement)) fail(`${label}: replacement is not a valid npm name`);
      else if (npm.includes(entry.replacement)) fail(`${label}: replacement must differ from the superseded name`);
    }
    if (
      ["superseded", "out-of-scope", "catalog-only"].includes(entry.disposition) &&
      !entry.reason &&
      !entry.replacement
    ) {
      fail(`${label}: ${entry.disposition} needs a reason`);
    }
  });

  const counted = catalogCounts(entries);
  const recorded = isRecord(value["counts"]) ? value["counts"] : {};
  for (const disposition of DISPOSITIONS) {
    if (recorded[disposition] !== counted[disposition]) {
      fail(`counts.${disposition} is ${String(recorded[disposition])}, but the entries total ${counted[disposition]}`);
    }
  }

  const registryNames = new Map(registry.map((item) => [item.name, item.family]));
  // Reconciliation runs both ways: a candidate cannot already be tracked, and
  // every tracked package must be catalogued or explicitly allowlisted.
  for (const entry of entries) {
    if (entry.disposition !== "candidate") continue;
    for (const name of entry.npm ?? []) {
      if (registryNames.has(name)) fail(`${entry.title}: ${name} is marked candidate but is already tracked`);
    }
  }
  for (const [name, family] of registryNames) {
    if (npmNames.has(name)) continue;
    if (family && catalogFamilies.has(family)) continue;
    if (UNLISTED.has(name)) continue;
    fail(`registry package ${name} is not in the catalog and is not on the unlisted allowlist`);
  }

  return failures;
}
