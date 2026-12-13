/**
 * Repositories the weekly repository audit resolved to 404, checked 2026-12-13.
 *
 * The dataset keeps the `repository` URL npm publishes, and the collector must
 * treat a failed lookup as unknown, so nothing in the data says the link is
 * dead. The site knows it here instead: add an entry only from a
 * `pnpm audit:repos` report, and remove it when the audit resolves the
 * repository again or the record points somewhere new.
 */
const KNOWN_MISSING = [
  "https://github.com/pureliani/solid-query",
  "https://github.com/Vexcited/solid-hcaptcha",
  "https://github.com/wundergraph/wundergraph",
];

/** GitHub paths ignore case and tolerate `.git` and a trailing slash. */
function normalise(value: string): string {
  return value.trim().replace(/\.git$/, "").replace(/\/+$/, "").toLowerCase();
}

export const KNOWN_MISSING_REPOSITORIES: ReadonlySet<string> = new Set(
  KNOWN_MISSING.map(normalise),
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
