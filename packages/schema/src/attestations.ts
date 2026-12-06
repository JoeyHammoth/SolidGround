/**
 * Attestation rules that a JSON schema cannot express. The schema can require an
 * `https://` string; it cannot say the host is one the project accepts, that the
 * handle names a real identity namespace, or that `2026-02-30` is not a date.
 * These checks run with registry validation, so a reviewed pull request cannot
 * merge a link to an arbitrary host.
 */

/**
 * Evidence must live where a reviewer can read it without an account. A CI run,
 * release, pull request or package page on these hosts satisfies that; anything
 * else is rejected rather than silently trusted.
 */
export const EVIDENCE_HOSTS = [
  "github.com",
  "gist.github.com",
  "raw.githubusercontent.com",
  "npmjs.com",
  "www.npmjs.com",
] as const;

const HANDLE_PATTERN = /^(github|npm):[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `YYYY-MM-DD` that is also a real calendar day. */
export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function urlProblem(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "is not a valid URL";
  }
  if (url.protocol !== "https:") return "must use https://";
  if (url.username || url.password) return "must not carry credentials";
  const host = url.hostname.toLowerCase();
  if (!(EVIDENCE_HOSTS as readonly string[]).includes(host)) {
    return `host "${host}" is not an allowed evidence host (${EVIDENCE_HOSTS.join(", ")})`;
  }
  if (url.pathname === "/" || url.pathname === "") {
    return "must point at a specific run, pull request, release or package, not the host root";
  }
  return null;
}

/**
 * Problems with every attestation in a registry entry. The caller has already
 * checked the JSON schema, so field types are trusted here; the messages still
 * name the index and field so a contributor can fix the YAML.
 */
export function registryAttestationProblems(value: unknown): string[] {
  if (!isRecord(value) || !Array.isArray(value["attestations"])) return [];
  const problems: string[] = [];
  value["attestations"].forEach((item, index) => {
    if (!isRecord(item)) {
      problems.push(`attestations[${index}]: must be an object`);
      return;
    }
    const version = item["version"];
    if (typeof version !== "string" || version.trim() === "") {
      problems.push(`attestations[${index}].version: must not be empty`);
    }
    const attestedBy = item["attestedBy"];
    if (typeof attestedBy === "string" && !HANDLE_PATTERN.test(attestedBy)) {
      problems.push(
        `attestations[${index}].attestedBy: must be "github:<handle>" or "npm:<handle>"`,
      );
    }
    const evidence = item["evidence"];
    if (typeof evidence === "string") {
      const problem = urlProblem(evidence);
      if (problem) problems.push(`attestations[${index}].evidence: ${problem}`);
    }
    const expires = item["expires"];
    if (typeof expires === "string" && !isRealDate(expires)) {
      problems.push(`attestations[${index}].expires: must be a real YYYY-MM-DD date`);
    }
  });
  return problems;
}

/** Every distinct evidence URL in an entry, for the reachability check. */
export function attestationEvidenceUrls(value: unknown): string[] {
  if (!isRecord(value) || !Array.isArray(value["attestations"])) return [];
  const urls = value["attestations"]
    .map((item) => (isRecord(item) ? item["evidence"] : null))
    .filter((url): url is string => typeof url === "string" && url.startsWith("https://"));
  return [...new Set(urls)];
}

export type EvidenceVerdict = "ok" | "warn" | "fail";

export interface EvidenceCheck {
  url: string;
  verdict: EvidenceVerdict;
  status: number | null;
  detail: string;
}

function judge(url: string, status: number): EvidenceCheck {
  if (status >= 200 && status < 400) {
    return { url, verdict: "ok", status, detail: `reachable (${status})` };
  }
  if (status === 404 || status === 410) {
    return { url, verdict: "fail", status, detail: `the evidence link does not exist (${status})` };
  }
  // A host can refuse an anonymous probe and still be a valid public page. These
  // statuses are reported, but a merge should not depend on a rate limiter.
  if ([401, 403, 405, 429].includes(status)) {
    return {
      url,
      verdict: "warn",
      status,
      detail: `reachable, but the host refused an anonymous check (${status})`,
    };
  }
  if (status >= 500) {
    return { url, verdict: "warn", status, detail: `host answered ${status}; retry before merging` };
  }
  return { url, verdict: "fail", status, detail: `returned ${status}` };
}

/**
 * Probe evidence links without letting a flaky host fail a pull request: only a
 * link that is gone or unreachable fails. A HEAD request is used first; a host
 * that rejects HEAD gets one GET before its status is judged.
 */
export async function checkEvidenceUrls(
  urls: readonly string[],
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<EvidenceCheck[]> {
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const checks: EvidenceCheck[] = [];
  for (const url of [...new Set(urls)]) {
    const request = (method: "HEAD" | "GET") =>
      doFetch(url, {
        method,
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
        headers: { "user-agent": "solid-ground-evidence-check" },
      });
    try {
      let response = await request("HEAD");
      if (response.status === 405 || response.status === 501) response = await request("GET");
      checks.push(judge(url, response.status));
    } catch (error) {
      checks.push({
        url,
        verdict: "fail",
        status: null,
        detail: `could not be reached (${(error as Error).message})`,
      });
    }
  }
  return checks;
}
