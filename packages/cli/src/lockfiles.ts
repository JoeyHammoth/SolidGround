import path from "node:path";
import { parse as parseYaml } from "yaml";

/**
 * Turn a manifest or lockfile into the package names it pulls in. The checker
 * only needs names and the declared range or resolved version to match against
 * the published dataset; it never runs an install.
 */

export interface PackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/** `<package>@<version-or-range>` with a scoped name kept whole. */
function nameFromSpecifier(specifier: string): string | null {
  const match = /^(@[^/]+\/[^@]+|[^@]+)@/.exec(specifier);
  return match?.[1] ?? null;
}

export function dependenciesOf(pkg: PackageJson): Map<string, string> {
  const result = new Map<string, string>();
  for (const group of [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies]) {
    for (const [name, range] of Object.entries(group ?? {})) result.set(name, range);
  }
  return result;
}

/**
 * npm lockfile v2/v3: `packages` keys are install paths, so the name is what
 * follows the last `node_modules/`.
 */
export function fromNpmLock(lock: {
  packages?: Record<string, { version?: string }>;
}): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(lock.packages ?? {})) {
    if (!key.includes("node_modules/")) continue;
    const name = key.slice(key.lastIndexOf("node_modules/") + "node_modules/".length);
    if (value.version) result.set(name, value.version);
  }
  return result;
}

interface PnpmLock {
  packages?: Record<string, unknown>;
  snapshots?: Record<string, unknown>;
  importers?: Record<
    string,
    {
      dependencies?: Record<string, unknown>;
      devDependencies?: Record<string, unknown>;
      optionalDependencies?: Record<string, unknown>;
    }
  >;
}

/**
 * pnpm keys are either `/name/1.2.3` (v5/v6) or `name@1.2.3` (v9), scoped names
 * included, with an optional peer suffix in parentheses.
 */
function pnpmKey(key: string): { name: string; version: string } | null {
  const cleaned = key.replace(/^\//, "").replace(/\(.*$/, "");
  const at = /^(@[^/]+\/[^@]+|[^@]+)@(.+)$/.exec(cleaned);
  if (at?.[1] && at[2]) return { name: at[1], version: at[2] };
  const slash = cleaned.lastIndexOf("/");
  if (slash <= 0) return null;
  const name = cleaned.slice(0, slash);
  const version = cleaned.slice(slash + 1);
  return version ? { name, version } : null;
}

export function fromPnpmLock(text: string): Map<string, string> {
  const lock = (parseYaml(text) ?? {}) as PnpmLock;
  const result = new Map<string, string>();
  for (const section of [lock.packages, lock.snapshots]) {
    for (const key of Object.keys(section ?? {})) {
      const parsed = pnpmKey(key);
      if (parsed && !result.has(parsed.name)) result.set(parsed.name, parsed.version);
    }
  }
  // A workspace manifest can list a dependency that no package entry resolves
  // yet (for example a local workspace package); keep its declared range.
  for (const importer of Object.values(lock.importers ?? {})) {
    for (const group of [
      importer.dependencies,
      importer.devDependencies,
      importer.optionalDependencies,
    ]) {
      for (const [name, raw] of Object.entries(group ?? {})) {
        // A v6/v9 importer entry is `{ specifier, version }`; a hand-written
        // or older manifest may still carry a plain range string.
        const range =
          typeof raw === "string"
            ? raw
            : typeof raw === "object" && raw !== null
              ? ["version", "specifier"]
                  .map((key) => (raw as Record<string, unknown>)[key])
                  .find((value): value is string => typeof value === "string")
              : undefined;
        if (range && !result.has(name)) result.set(name, range);
      }
    }
  }
  return result;
}

/**
 * Yarn berry writes a YAML document with `__metadata`; classic Yarn v1 writes
 * quoted selector blocks followed by `version "..."`.
 */
export function fromYarnLock(text: string): Map<string, string> {
  if (/^__metadata:/m.test(text)) return fromYarnBerry(text);
  return fromYarnClassic(text);
}

function fromYarnBerry(text: string): Map<string, string> {
  const doc = (parseYaml(text) ?? {}) as Record<string, unknown>;
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(doc)) {
    if (key === "__metadata") continue;
    const name = nameFromSpecifier(key);
    const version =
      typeof value === "object" && value !== null
        ? (value as Record<string, unknown>)["version"]
        : undefined;
    if (name && typeof version === "string" && !result.has(name)) result.set(name, version);
  }
  return result;
}

function fromYarnClassic(text: string): Map<string, string> {
  const result = new Map<string, string>();
  let names: string[] = [];
  let version: string | null = null;
  const flush = () => {
    for (const name of names) {
      if (version && !result.has(name)) result.set(name, version);
    }
    names = [];
    version = null;
  };

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (!line.startsWith(" ") && line.trimEnd().endsWith(":")) {
      flush();
      const header = line.trim().slice(0, -1);
      names = header
        .split(/,\s*/)
        .map((entry) => entry.trim().replace(/^"|"$/g, ""))
        .map(nameFromSpecifier)
        .filter((name): name is string => name !== null);
      continue;
    }
    const resolved = /^\s+version\s+"([^"]+)"/.exec(line);
    if (resolved?.[1]) version = resolved[1];
  }
  flush();
  return result;
}

/** Pick the parser from the filename, so a caller does not have to sniff. */
export function parseDependencies(file: string, text: string): Map<string, string> {
  const base = path.basename(file);
  if (base === "package.json") return dependenciesOf(JSON.parse(text) as PackageJson);
  if (base === "package-lock.json" || base === "npm-shrinkwrap.json") {
    return fromNpmLock(JSON.parse(text) as { packages?: Record<string, { version?: string }> });
  }
  if (base === "pnpm-lock.yaml") return fromPnpmLock(text);
  if (base === "yarn.lock") return fromYarnLock(text);
  throw new Error(`unsupported input ${base}; pass package.json, package-lock.json, pnpm-lock.yaml or yarn.lock`);
}
