import { describe, expect, it } from "vitest";
import {
  parseActionsRunUrl,
  verifyAttestationRun,
  verifyAttestationRuns,
} from "../src/index.js";

function run(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 123456,
    name: "CI",
    path: ".github/workflows/ci.yml",
    event: "push",
    status: "completed",
    conclusion: "success",
    head_branch: "main",
    head_sha: "a".repeat(40),
    created_at: "2026-12-01T00:00:00Z",
    html_url: "https://github.com/owner/repo/actions/runs/123456",
    repository: { full_name: "owner/repo" },
    ...overrides,
  };
}

function respond(body: unknown, status = 200): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

const url = "https://github.com/owner/repo/actions/runs/123456";

describe("parseActionsRunUrl", () => {
  it("accepts a canonical run link, with a query or trailing slash", () => {
    expect(parseActionsRunUrl(url)).toEqual({ owner: "owner", repo: "repo", id: 123456, url });
    expect(parseActionsRunUrl(`${url}?check_suite_id=1`)).toEqual({
      owner: "owner",
      repo: "repo",
      id: 123456,
      url,
    });
    expect(parseActionsRunUrl(`${url}/`)?.id).toBe(123456);
  });

  it("rejects anything that is not a GitHub Actions run", () => {
    expect(parseActionsRunUrl("https://github.com/owner/repo/pull/1")).toBeNull();
    expect(parseActionsRunUrl("https://github.com/owner/repo/actions/runs/not-a-number")).toBeNull();
    expect(parseActionsRunUrl("https://npmjs.com/package/example")).toBeNull();
    expect(parseActionsRunUrl("http://github.com/owner/repo/actions/runs/1")).toBeNull();
  });
});

describe("verifyAttestationRun", () => {
  it("passes a successful run in the repository named by the link", async () => {
    let requested = "";
    let headers: HeadersInit | undefined;
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      requested = String(input);
      headers = init?.headers;
      return new Response(JSON.stringify(run()), { status: 200 });
    }) as unknown as typeof fetch;

    const check = await verifyAttestationRun(url, { fetch: fetchImpl, token: "secret" });
    expect(check.verdict).toBe("ok");
    expect(check.detail).toContain("completed successfully: CI on main");
    expect(requested).toBe("https://api.github.com/repos/owner/repo/actions/runs/123456");
    expect((headers as Record<string, string>).authorization).toBe("Bearer secret");
  });

  it("fails when the run belongs to another repository", async () => {
    const check = await verifyAttestationRun(url, {
      fetch: respond(run({ repository: { full_name: "someone/else" } })),
    });
    expect(check.verdict).toBe("fail");
    expect(check.detail).toContain("belongs to someone/else");
  });

  it("fails when the run did not succeed", async () => {
    const check = await verifyAttestationRun(url, {
      fetch: respond(run({ conclusion: "failure" })),
    });
    expect(check.verdict).toBe("fail");
    expect(check.detail).toContain('concluded "failure"');
  });

  it("warns while a run is still going", async () => {
    const check = await verifyAttestationRun(url, {
      fetch: respond(run({ status: "in_progress", conclusion: null })),
    });
    expect(check.verdict).toBe("warn");
    expect(check.detail).toContain("in_progress");
  });

  it("fails a run that does not exist or is not public", async () => {
    const check = await verifyAttestationRun(url, { fetch: respond({}, 404) });
    expect(check.verdict).toBe("fail");
    expect(check.detail).toContain("not public");
  });

  it("warns when GitHub refuses the API request", async () => {
    const check = await verifyAttestationRun(url, { fetch: respond({}, 403) });
    expect(check.verdict).toBe("warn");
    expect(check.detail).toContain("retry with a token");
  });

  it("fails a run that never answers", async () => {
    const fetchImpl = (async () => {
      throw new Error("timeout");
    }) as unknown as typeof fetch;
    const check = await verifyAttestationRun(url, { fetch: fetchImpl });
    expect(check.verdict).toBe("fail");
    expect(check.detail).toContain("could not be reached");
  });

  it("fails a link that is not a run before making a request", async () => {
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;
    const check = await verifyAttestationRun("https://github.com/owner/repo/pull/1", {
      fetch: fetchImpl,
    });
    expect(check.verdict).toBe("fail");
    expect(called).toBe(false);
  });

  it("checks each distinct run once", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return new Response(JSON.stringify(run()), { status: 200 });
    }) as unknown as typeof fetch;
    const checks = await verifyAttestationRuns([url, url], { fetch: fetchImpl });
    expect(checks).toHaveLength(1);
    expect(calls).toBe(1);
  });
});
