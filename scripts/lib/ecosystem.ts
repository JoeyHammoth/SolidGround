import { JSDOM } from "jsdom";
import {
  catalogCounts,
  type CatalogEntry,
  type CatalogDisposition,
  type CoverageCatalog,
} from "../../packages/schema/src/catalog.js";

/**
 * The official ecosystem page is a single server-rendered document: there is
 * no JSON API. Its cards are `<section><h2>Category</h2><ul><li><h3><a>`.
 * Parsing that structure is enough to reproduce the page exactly, so the
 * weekly sync needs neither a browser nor a headless runner.
 */
export const ECOSYSTEM_SOURCE = "https://www.solidjs.com/ecosystem/";

export const PAGE_CATEGORIES = [
  "Primitives",
  "Routers",
  "Data",
  "Data Visualization",
  "UI",
  "Plugins",
  "Starters",
  "Build Utilities",
  "Add Ons",
  "Testing",
] as const;

export type PageCategory = (typeof PAGE_CATEGORIES)[number];

export interface PageProject {
  title: string;
  url: string;
  categories: string[];
  description: string | null;
}

export interface CatalogChange {
  entry: CatalogEntry;
  before: string[];
  after: string[];
}

export interface CatalogDrift {
  added: PageProject[];
  removed: CatalogEntry[];
  changed: CatalogChange[];
  pageProjects: number;
  pageCards: number;
}

export interface ProjectResolution {
  npm: string[];
  disposition: Extract<CatalogDisposition, "tracked" | "candidate" | "out-of-scope" | "catalog-only">;
  reason: string | null;
  packageName: string | null;
}

export interface RegistryProposal {
  name: string;
  file: string;
  data: Record<string, unknown>;
}

const NPM_NAME = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const REGISTRY = "https://registry.npmjs.org";
export const MIN_PROJECTS = 100;
export const MAX_REMOVAL_RATIO = 0.2;
const SYNC_UA =
  "solid-ground-catalog-sync/0.1 (+https://github.com/JoeyHammoth/SolidGround; ecosystem coverage sync)";

function text(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function anchorTitle(anchor: Element): string {
  return text(anchor.textContent).replace(/\s*\(opens in a new tab\)\s*$/i, "").trim();
}

/**
 * Cards are repeated in every category they belong to (236 cards for 156
 * projects), so merge by URL and collect categories in page order.
 */
export function parseEcosystemHtml(html: string): PageProject[] {
  const document = new JSDOM(html).window.document;
  const projects = new Map<string, PageProject>();
  let cards = 0;

  for (const heading of document.querySelectorAll("h3")) {
    const anchor = heading.querySelector("a[href]");
    const href = anchor?.getAttribute("href");
    if (!anchor || !href || !/^https?:\/\//i.test(href)) continue;

    const category = text(heading.closest("section")?.querySelector("h2")?.textContent);
    if (!(PAGE_CATEGORIES as readonly string[]).includes(category)) continue;

    const url = new URL(href, ECOSYSTEM_SOURCE).href;
    const title = anchorTitle(anchor);
    if (!title) continue;
    cards += 1;

    const card = heading.closest("li") ?? heading.parentElement;
    const description = text(card?.querySelector('p[class*="description"]')?.textContent) || null;

    const existing = projects.get(url);
    if (existing) {
      if (!existing.categories.includes(category)) existing.categories.push(category);
      continue;
    }
    projects.set(url, { title, url, categories: [category], description });
  }

  return [...projects.values()];
}

/** A guard that fails closed when the page layout or fetch is wrong. */
export function plausibilityProblem(
  projectCount: number,
  catalogCount: number,
  removedCount: number,
): string | null {
  if (projectCount < MIN_PROJECTS) {
    return `parsed ${projectCount} projects, expected at least ${MIN_PROJECTS}; the page layout likely changed`;
  }
  const ratio = catalogCount > 0 ? removedCount / catalogCount : 0;
  if (ratio > MAX_REMOVAL_RATIO) {
    return `would remove ${removedCount} of ${catalogCount} projects (${Math.round(
      ratio * 100,
    )}%); rerun with --allow-large-change after checking the page`;
  }
  return null;
}

function sameCategories(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((value, index) => value === b[index]);
}

export function catalogDrift(catalog: CoverageCatalog, projects: PageProject[]): CatalogDrift {
  const pageByUrl = new Map(projects.map((project) => [project.url, project]));
  const catalogByUrl = new Map(catalog.entries.map((entry) => [entry.url, entry]));

  const added = projects.filter((project) => !catalogByUrl.has(project.url));
  const removed = catalog.entries.filter((entry) => !pageByUrl.has(entry.url));
  const changed: CatalogChange[] = [];
  for (const entry of catalog.entries) {
    const project = pageByUrl.get(entry.url);
    if (!project) continue;
    if (
      project.title !== entry.title ||
      !sameCategories(project.categories, entry.pageCategories)
    ) {
      changed.push({ entry, before: entry.pageCategories, after: project.categories });
    }
  }

  const cards = projects.reduce((total, project) => total + project.categories.length, 0);
  return {
    added,
    removed,
    changed,
    pageProjects: projects.length,
    pageCards: cards,
  };
}

export function hasDrift(drift: CatalogDrift): boolean {
  return drift.added.length > 0 || drift.removed.length > 0 || drift.changed.length > 0;
}

export function nextCatalogVersion(current: string, date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const prefix = `${year}.${month}.`;
  if (!current.startsWith(prefix)) return `${prefix}1`;
  const build = Number.parseInt(current.slice(prefix.length), 10);
  return `${prefix}${Number.isFinite(build) ? build + 1 : 1}`;
}

function sortEntries(entries: CatalogEntry[]): CatalogEntry[] {
  return [...entries].sort((a, b) => {
    const left = a.title.toLowerCase();
    const right = b.title.toLowerCase();
    return left < right ? -1 : left > right ? 1 : 0;
  });
}

/**
 * Update the page-owned fields (title, categories) while preserving every
 * human decision (npm mapping, disposition, reason, family). New projects
 * enter as catalog-only until the resolver decides whether they are in scope.
 */
export function mergeCatalog(
  catalog: CoverageCatalog,
  projects: PageProject[],
  options: { version: string; retrievedAt: string },
): CoverageCatalog {
  const pageByUrl = new Map(projects.map((project) => [project.url, project]));
  const entries: CatalogEntry[] = [];

  for (const entry of catalog.entries) {
    const project = pageByUrl.get(entry.url);
    if (!project) continue;
    entries.push({
      ...entry,
      title: project.title,
      pageCategories: [...project.categories],
    });
  }

  const known = new Set(entries.map((entry) => entry.url));
  for (const project of projects) {
    if (known.has(project.url)) continue;
    entries.push({
      title: project.title,
      url: project.url,
      pageCategories: [...project.categories],
      npm: [],
      disposition: "catalog-only",
      reason: "new page project; npm package not resolved yet",
    });
  }

  const sorted = sortEntries(entries);
  return {
    version: options.version,
    source: ECOSYSTEM_SOURCE,
    retrievedAt: options.retrievedAt,
    projects: sorted.length,
    counts: catalogCounts(sorted),
    entries: sorted,
  };
}

/** Apply resolver output only to newly added entries; existing decisions stand. */
export function applyResolutions(
  catalog: CoverageCatalog,
  resolutions: Map<string, ProjectResolution>,
): CoverageCatalog {
  const entries = catalog.entries.map((entry) => {
    const resolution = resolutions.get(entry.url);
    if (!resolution) return entry;
    const next: CatalogEntry = {
      ...entry,
      npm: [...resolution.npm],
      disposition: resolution.disposition,
    };
    if (resolution.reason) next.reason = resolution.reason;
    else delete next.reason;
    return next;
  });
  return { ...catalog, counts: catalogCounts(entries), entries };
}

function latestVersion(packument: NpmPackument): NpmVersion | null {
  const latest = packument["dist-tags"]?.latest;
  if (latest && packument.versions?.[latest]) return packument.versions[latest] ?? null;
  const versions = Object.values(packument.versions ?? {});
  return versions.at(-1) ?? null;
}

function solidRange(version: NpmVersion | null): string | null {
  return (
    version?.peerDependencies?.["solid-js"] ??
    version?.dependencies?.["solid-js"] ??
    version?.optionalDependencies?.["solid-js"] ??
    null
  );
}

export interface NpmVersion {
  version?: string;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  dependencies?: Record<string, string>;
  repository?: string | { type?: string; url?: string };
}

export interface NpmPackument {
  name?: string;
  "dist-tags"?: Record<string, string>;
  versions?: Record<string, NpmVersion>;
  repository?: string | { type?: string; url?: string };
}

export function normalizeRepository(value: string | { url?: string } | undefined): string | null {
  const raw = typeof value === "string" ? value : value?.url;
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^git\+/, "")
    .replace(/^git:\/\//, "https://")
    .replace(/^ssh:\/\/git@/, "https://")
    .replace(/^git@github\.com:/, "https://github.com/")
    .replace(/^github:/, "https://github.com/")
    .replace(/\.git$/, "")
    .replace(/\/+$/, "");
  try {
    const url = new URL(cleaned);
    if (url.hostname !== "github.com") return cleaned.toLowerCase();
    const parts = url.pathname.split("/").filter(Boolean).slice(0, 2);
    return parts.length === 2
      ? `https://github.com/${parts[0]}/${parts[1]}`.toLowerCase()
      : cleaned.toLowerCase();
  } catch {
    return null;
  }
}

async function getJson(
  url: string,
  fetchImpl: typeof fetch,
  options: { retryOn429?: boolean } = {},
): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetchImpl(url, {
      headers: { "user-agent": SYNC_UA, accept: "application/json" },
      signal: AbortSignal.timeout(25_000),
    });
    if (response.status === 429 && options.retryOn429 && attempt === 0) {
      const retry = Number(response.headers.get("retry-after") ?? "2");
      const seconds = Math.min(Number.isFinite(retry) ? retry : 2, 5);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      continue;
    }
    if (response.status === 404) throw new Error("not found");
    if (!response.ok) throw new Error(`${url} returned ${response.status}`);
    return response.json();
  }
  throw new Error(`${url} was rate limited twice`);
}

interface SearchResult {
  package?: { name?: string; description?: string; links?: { repository?: string } };
}

async function npmSearch(textQuery: string, fetchImpl: typeof fetch): Promise<SearchResult[]> {
  const url = `${REGISTRY}/-/v1/search?text=${encodeURIComponent(textQuery)}&size=20`;
  const body = (await getJson(url, fetchImpl, { retryOn429: true })) as { objects?: SearchResult[] };
  return Array.isArray(body.objects) ? body.objects : [];
}

async function npmPackument(name: string, fetchImpl: typeof fetch): Promise<NpmPackument | null> {
  try {
    return (await getJson(
      `${REGISTRY}/${encodeURIComponent(name).replace(/%40/g, "@")}`,
      fetchImpl,
      { retryOn429: true },
    )) as NpmPackument;
  } catch (error) {
    if ((error as Error).message === "not found") return null;
    throw error;
  }
}

function declaredSolid(packument: NpmPackument): boolean {
  // Scope follows the latest published version, matching the catalog rule and
  // the out-of-scope reasons. An old Solid 1 dependency does not put a package
  // that has since dropped Solid back in scope.
  return solidRange(latestVersion(packument)) !== null;
}

interface Candidate {
  name: string;
  packument: NpmPackument;
  solid: boolean;
  exact: boolean;
  repositoryMatch: boolean;
}

/**
 * Resolve a page project to an npm package. Only exact names and repository
 * matches are trusted: npm search is useful for finding a scoped adapter, not
 * for guessing a package by title alone.
 */
export async function resolveProject(
  project: PageProject,
  options: {
    fetchImpl?: typeof fetch;
    registryNames?: Set<string>;
    delayMs?: number;
  } = {},
): Promise<ProjectResolution> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const registryNames = options.registryNames ?? new Set<string>();
  const expectedRepo = normalizeRepository(project.url);
  const candidates = new Map<string, Candidate>();

  const consider = (name: string, packument: NpmPackument, exact: boolean): void => {
    const existing = candidates.get(name);
    if (existing) {
      existing.exact ||= exact;
      existing.repositoryMatch ||= normalizeRepository(packument.repository) === expectedRepo;
      return;
    }
    candidates.set(name, {
      name,
      packument,
      solid: declaredSolid(packument),
      exact,
      repositoryMatch: normalizeRepository(packument.repository) === expectedRepo,
    });
  };

  const title = project.title.trim();
  if (NPM_NAME.test(title)) {
    const packument = await npmPackument(title, fetchImpl);
    if (packument) consider(title, packument, true);
  }

  let searchFailed = false;
  if (project.title.length >= 2) {
    try {
      const results = await npmSearch(project.title, fetchImpl);
      for (const result of results.slice(0, 10)) {
        const name = result.package?.name;
        if (!name || !NPM_NAME.test(name)) continue;
        const linkedRepo = normalizeRepository(result.package?.links?.repository);
        if (name !== title && linkedRepo !== expectedRepo) continue;
        const packument = await npmPackument(name, fetchImpl);
        if (!packument) continue;
        consider(name, packument, name === title);
        if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      }
    } catch (error) {
      // Search is a discovery convenience; an exact name may already be enough.
      // Only surface the failure when it actually leaves the project unresolved.
      searchFailed = true;
      if (candidates.size === 0) {
        console.warn(
          `catalog:sync: npm search failed for ${project.title}: ${(error as Error).message}`,
        );
      }
    }
  }

  const ranked = [...candidates.values()].sort((a, b) => {
    const score = (candidate: Candidate): number =>
      (candidate.solid ? 100 : 0) +
      (candidate.repositoryMatch ? 20 : 0) +
      (candidate.exact ? 10 : 0);
    return score(b) - score(a) || a.name.localeCompare(b.name);
  });

  const chosen = ranked[0];
  if (!chosen) {
    return {
      npm: [],
      disposition: "catalog-only",
      reason: searchFailed
        ? "npm search failed; no package resolved"
        : "no npm package with a solid-js dependency found",
      packageName: null,
    };
  }
  if (!chosen.solid) {
    return {
      npm: [chosen.name],
      disposition: "out-of-scope",
      reason: "latest version declares no solid-js dependency",
      packageName: chosen.name,
    };
  }
  if (registryNames.has(chosen.name)) {
    return {
      npm: [chosen.name],
      disposition: "tracked",
      reason: null,
      packageName: chosen.name,
    };
  }
  return {
    npm: [chosen.name],
    disposition: "candidate",
    reason: null,
    packageName: chosen.name,
  };
}

const CATEGORY_PRIORITY: Record<string, string> = {
  "Build Utilities": "build-tools",
  Data: "data-fetching",
  "Data Visualization": "other",
  Plugins: "build-tools",
  Primitives: "primitives",
  Routers: "routing",
  Starters: "other",
  Testing: "testing",
  UI: "ui-components",
  "Add Ons": "other",
};

const FAMILY_SCOPES: Record<string, string> = {
  "@ark-ui": "ark-ui",
  "@corvu": "corvu",
  "@formisch": "formisch",
  "@kobalte": "kobalte",
  "@modular-forms": "modular-forms",
  "@solid-primitives": "solid-primitives",
  "@suid": "suid",
  "@tanstack": "tanstack",
};

export function registryCategory(categories: string[]): string {
  for (const category of categories) {
    const mapped = CATEGORY_PRIORITY[category];
    if (mapped) return mapped;
  }
  return "other";
}

export function familyFor(name: string): string | null {
  if (!name.startsWith("@")) return null;
  const scope = name.split("/")[0] ?? "";
  return FAMILY_SCOPES[scope] ?? null;
}

export function registryFileName(name: string): string {
  return `${name.replace(/^@/, "").replace(/\//g, "-").toLowerCase()}.yml`;
}

/**
 * A proposal that includes a registry file must be internally consistent: a
 * `candidate` row plus a tracked registry package fails `catalog:check`. Mark
 * those rows tracked so the review branch is a coherent, mergeable proposal;
 * the human merge is still the promotion.
 */
/**
 * Never introduce a second catalog row for the same npm package: `catalog:check`
 * rejects duplicate npm names, and two rows would split one package's evidence.
 * Existing entries are reserved first, then names proposed earlier in this run.
 */
export function avoidDuplicateCatalogPackages(
  catalog: CoverageCatalog,
  resolutions: Map<string, ProjectResolution>,
): Map<string, ProjectResolution> {
  const known = new Map<string, string>();
  for (const entry of catalog.entries) {
    for (const name of entry.npm ?? []) known.set(name, entry.url);
  }
  const out = new Map(resolutions);
  for (const [url, resolution] of resolutions) {
    const name = resolution.packageName;
    const existing = name ? known.get(name) : undefined;
    if (existing && existing !== url) {
      out.set(url, {
        npm: [],
        disposition: "catalog-only",
        reason: `npm package ${name} is already catalogued at ${existing}`,
        packageName: null,
      });
    } else if (name) {
      // Also reserve names proposed earlier in this same run.
      known.set(name, url);
    }
  }
  return out;
}

export function withProposedTracked(
  resolutions: Map<string, ProjectResolution>,
  proposals: RegistryProposal[],
): Map<string, ProjectResolution> {
  const proposed = new Set(proposals.map((proposal) => proposal.name));
  return new Map(
    [...resolutions].map(([url, resolution]) => {
      if (
        resolution.disposition === "candidate" &&
        resolution.packageName &&
        proposed.has(resolution.packageName)
      ) {
        return [url, { ...resolution, disposition: "tracked" as const }];
      }
      return [url, resolution];
    }),
  );
}

export function proposeRegistryEntry(
  project: PageProject,
  resolution: ProjectResolution,
): RegistryProposal | null {
  if (resolution.disposition !== "candidate" || !resolution.packageName) return null;
  const name = resolution.packageName;
  return {
    name,
    file: registryFileName(name),
    data: {
      name,
      category: registryCategory(project.categories),
      tracked: true,
      family: familyFor(name),
      aliases: [],
      supersededBy: null,
      alternatives: [],
      notes: project.description?.slice(0, 1000) ?? "Listed on the official Solid ecosystem page.",
      attestations: [],
    },
  };
}

export function renderReport(
  drift: CatalogDrift,
  resolutions: Map<string, ProjectResolution>,
  proposals: RegistryProposal[],
): string {
  const lines = [
    "<!-- catalog-sync-report -->",
    "## Official ecosystem page sync",
    "",
    `- Page projects: **${drift.pageProjects}** (${drift.pageCards} category cards)`,
    `- Added: **${drift.added.length}**`,
    `- Removed: **${drift.removed.length}**`,
    `- Title or category changes: **${drift.changed.length}**`,
    "",
  ];

  if (drift.added.length > 0) {
    lines.push("### Added", "");
    for (const project of drift.added) {
      const resolution = resolutions.get(project.url);
      const status = resolution
        ? resolution.disposition === "catalog-only"
          ? `catalog-only — ${resolution.reason ?? "unresolved"}`
          : `${resolution.disposition}${resolution.npm.length ? ` — \`${resolution.npm.join("`, `")}\`` : ""}`
        : "catalog-only — resolver not run";
      lines.push(`- **${project.title}** — ${project.url} — ${status}`);
    }
    lines.push("");
  }

  if (drift.removed.length > 0) {
    lines.push("### Removed (no longer on the page)", "");
    for (const entry of drift.removed) {
      lines.push(`- **${entry.title}** — ${entry.url} — was \`${entry.disposition}\``);
    }
    lines.push("");
  }

  if (drift.changed.length > 0) {
    lines.push("### Title or category changes", "");
    for (const change of drift.changed) {
      lines.push(
        `- **${change.entry.title}** — ${change.entry.url} — ${change.before.join(", ")} → ${change.after.join(", ")}`,
      );
    }
    lines.push("");
  }

  if (proposals.length > 0) {
    lines.push("### Proposed registry entries", "");
    for (const proposal of proposals) {
      lines.push(`- \`${proposal.name}\` → \`registry/packages/${proposal.file}\``);
    }
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}
