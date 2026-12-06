/**
 * v2 attestation evidence: resolve a cited GitHub Actions run through the API.
 *
 * The reachability check in `attestations.ts` only proves the HTML page answers.
 * This proves the run exists in the repository named by the link, finished
 * successfully, and is the run a reviewer would open. A link that points at a
 * different repository, a failed run, or a run that is still going cannot back
 * a claim that a package is ready.
 */

export interface ActionsRunRef {
  owner: string;
  repo: string;
  id: number;
  /** Canonical HTML URL, without a query string or fragment. */
  url: string;
}

export type RunVerdict = "ok" | "warn" | "fail";

export interface RunCheck {
  url: string;
  verdict: RunVerdict;
  status: number | null;
  detail: string;
  run?: {
    id: number;
    name: string | null;
    path: string | null;
    event: string | null;
    status: string | null;
    conclusion: string | null;
    headBranch: string | null;
    headSha: string | null;
    createdAt: string | null;
    htmlUrl: string | null;
  };
}

const RUN_PATH = /^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/actions\/runs\/(\d+)\/?$/;

/** Only a canonical `github.com/<owner>/<repo>/actions/runs/<id>` link. */
export function parseActionsRunUrl(raw: string): ActionsRunRef | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "github.com") return null;
  const match = RUN_PATH.exec(url.pathname);
  if (!match) return null;
  const [, owner, repo, id] = match;
  if (!owner || !repo || !id) return null;
  return {
    owner,
    repo,
    id: Number(id),
    url: `https://github.com/${owner}/${repo}/actions/runs/${id}`,
  };
}

interface ApiRun {
  id?: unknown;
  name?: unknown;
  path?: unknown;
  event?: unknown;
  status?: unknown;
  conclusion?: unknown;
  head_branch?: unknown;
  head_sha?: unknown;
  created_at?: unknown;
  html_url?: unknown;
  repository?: { full_name?: unknown };
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function summary(run: ApiRun): NonNullable<RunCheck["run"]> {
  return {
    id: number(run.id) ?? 0,
    name: text(run.name),
    path: text(run.path),
    event: text(run.event),
    status: text(run.status),
    conclusion: text(run.conclusion),
    headBranch: text(run.head_branch),
    headSha: text(run.head_sha),
    createdAt: text(run.created_at),
    htmlUrl: text(run.html_url),
  };
}

/**
 * Ask GitHub for one run and judge it. Network and permission problems warn
 * instead of failing: a rate limiter should not reject an otherwise sound
 * claim, but a missing, foreign or failed run is a hard failure.
 */
export async function verifyAttestationRun(
  raw: string,
  options: { fetch?: typeof fetch; token?: string | null; timeoutMs?: number } = {},
): Promise<RunCheck> {
  const ref = parseActionsRunUrl(raw);
  if (!ref) {
    return {
      url: raw,
      verdict: "fail",
      status: null,
      detail: "is not a GitHub Actions run URL (github.com/<owner>/<repo>/actions/runs/<id>)",
    };
  }

  const doFetch = options.fetch ?? fetch;
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "solid-ground-attestation-check",
  };
  if (options.token) headers.authorization = `Bearer ${options.token}`;

  let response: Response;
  try {
    response = await doFetch(
      `https://api.github.com/repos/${ref.owner}/${ref.repo}/actions/runs/${ref.id}`,
      {
        headers,
        signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
      },
    );
  } catch (error) {
    return {
      url: ref.url,
      verdict: "fail",
      status: null,
      detail: `could not be reached (${(error as Error).message})`,
    };
  }

  if (response.status === 404) {
    return {
      url: ref.url,
      verdict: "fail",
      status: 404,
      detail: "the run does not exist, or is not public",
    };
  }
  if (response.status === 403 || response.status === 429) {
    return {
      url: ref.url,
      verdict: "warn",
      status: response.status,
      detail: `GitHub refused the API request (${response.status}); retry with a token`,
    };
  }
  if (!response.ok) {
    return {
      url: ref.url,
      verdict: "fail",
      status: response.status,
      detail: `GitHub API returned ${response.status}`,
    };
  }

  let run: ApiRun;
  try {
    run = (await response.json()) as ApiRun;
  } catch {
    return { url: ref.url, verdict: "fail", status: response.status, detail: "GitHub API returned invalid JSON" };
  }

  const fullName = text(run.repository?.full_name);
  if (fullName?.toLowerCase() !== `${ref.owner}/${ref.repo}`.toLowerCase()) {
    return {
      url: ref.url,
      verdict: "fail",
      status: response.status,
      detail: `the run belongs to ${fullName ?? "an unknown repository"}, not ${ref.owner}/${ref.repo}`,
      run: summary(run),
    };
  }
  if (number(run.id) !== ref.id) {
    return {
      url: ref.url,
      verdict: "fail",
      status: response.status,
      detail: `GitHub returned run ${String(run.id)}, not ${ref.id}`,
      run: summary(run),
    };
  }

  const status = text(run.status);
  const conclusion = text(run.conclusion);
  if (status !== "completed") {
    return {
      url: ref.url,
      verdict: "warn",
      status: response.status,
      detail: `the run is ${status ?? "not completed"}, so it cannot back a claim yet`,
      run: summary(run),
    };
  }
  if (conclusion !== "success") {
    return {
      url: ref.url,
      verdict: "fail",
      status: response.status,
      detail: `the run concluded "${conclusion ?? "with no conclusion"}", not success`,
      run: summary(run),
    };
  }

  const name = text(run.name) ?? text(run.path) ?? "workflow";
  const branch = text(run.head_branch);
  return {
    url: ref.url,
    verdict: "ok",
    status: response.status,
    detail: `completed successfully: ${name}${branch ? ` on ${branch}` : ""}`,
    run: summary(run),
  };
}

/**
 * Verify each distinct run once, in order, so a registry with many claims does
 * not spend its unauthenticated rate limit on duplicates.
 */
export async function verifyAttestationRuns(
  urls: readonly string[],
  options: { fetch?: typeof fetch; token?: string | null; timeoutMs?: number } = {},
): Promise<RunCheck[]> {
  const checks: RunCheck[] = [];
  for (const url of [...new Set(urls)]) checks.push(await verifyAttestationRun(url, options));
  return checks;
}
