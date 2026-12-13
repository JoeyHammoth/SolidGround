import { USER_AGENT } from "./npm.js";

const GITHUB_API = "https://api.github.com";

export interface GithubRepo {
  owner: string;
  repo: string;
}

/** Resolve a normalised `repository` URL to a GitHub owner/name pair. */
export function githubRepo(repository: string | null | undefined): GithubRepo | null {
  if (!repository) return null;
  let url: URL;
  try {
    url = new URL(repository);
  } catch {
    return null;
  }
  if (url.hostname !== "github.com") return null;
  const [owner, rawRepo] = url.pathname.split("/").filter(Boolean);
  if (!owner || !rawRepo) return null;
  const repo = rawRepo.replace(/\.git$/, "");
  return repo ? { owner, repo } : null;
}

export interface ArchiveLookupOptions {
  /** Required in practice: unauthenticated GitHub allows only 60 requests an hour. */
  token?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * The repository's `archived` flag, or null when it could not be read. A null
 * keeps the collector's last known value (false), so a failed request cannot
 * downgrade a record on its own.
 */
export async function fetchRepoArchived(
  repository: string | null | undefined,
  options: ArchiveLookupOptions = {},
): Promise<boolean | null> {
  const target = githubRepo(repository);
  const token = options.token?.trim();
  if (!target || !token) return null;

  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 10_000);
  try {
    const response = await fetchImpl(`${GITHUB_API}/repos/${target.owner}/${target.repo}`, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "user-agent": USER_AGENT,
        "x-github-api-version": "2022-11-28",
      },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { archived?: unknown };
    return typeof body.archived === "boolean" ? body.archived : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export type ArchiveLookup = (repository: string | null) => Promise<boolean | null>;

/**
 * One lookup per repository per run. Families often share a monorepo, and the
 * GitHub rate limit is the reason this signal needs a token at all.
 */
export function createArchiveLookup(options: ArchiveLookupOptions = {}): ArchiveLookup {
  const cache = new Map<string, Promise<boolean | null>>();
  return (repository) => {
    const target = githubRepo(repository);
    if (!target) return Promise.resolve(null);
    const key = `${target.owner}/${target.repo}`.toLowerCase();
    let pending = cache.get(key);
    if (!pending) {
      pending = fetchRepoArchived(repository, options);
      cache.set(key, pending);
    }
    return pending;
  };
}
