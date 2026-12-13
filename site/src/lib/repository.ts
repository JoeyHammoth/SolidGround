import known from "./known-missing.json";

/**
 * Repositories the weekly repository audit resolved to 404.
 *
 * `known-missing.json` is generated, not written by hand: run
 * `GITHUB_TOKEN=… pnpm audit:repos --data data --write-known site/src/lib/known-missing.json`
 * against the published edition. The workflow checks this file against a live
 * run, so a repository that disappears, or one that comes back, fails the run
 * and names the entry to regenerate.
 *
 * The dataset keeps the `repository` URL npm publishes, and the collector must
 * treat a failed lookup as unknown, so nothing in the data says a link is dead.
 * The site knows it from this file.
 */
function normalise(value: string): string {
  return value.trim().replace(/\.git$/, "").replace(/\/+$/, "").toLowerCase();
}

export const KNOWN_MISSING_CHECKED_AT: string = known.checkedAt;

export const KNOWN_MISSING_REPOSITORIES: ReadonlySet<string> = new Set(
  known.repositories.map(normalise),
);

export type RepositoryLink =
  | { kind: "link"; href: string }
  | { kind: "missing"; href: string }
  | { kind: "none" };

/**
 * How to render a record's repository URL. `missing` still carries the URL so a
 * reader can see what npm publishes, but the page must not present it as a
 * working link.
 */
export function repositoryLink(repository: string | null | undefined): RepositoryLink {
  if (!repository) return { kind: "none" };
  return KNOWN_MISSING_REPOSITORIES.has(normalise(repository))
    ? { kind: "missing", href: repository }
    : { kind: "link", href: repository };
}
