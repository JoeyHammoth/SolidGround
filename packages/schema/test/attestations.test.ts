import { describe, expect, it } from "vitest";
import {
  checkEvidenceUrls,
  registryAttestationProblems,
  validateRegistryEntry,
} from "../src/index.js";

function entry(attestations: unknown[]): Record<string, unknown> {
  return { name: "@example/lib", category: "state", tracked: true, attestations };
}

function claim(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    claim: "ready",
    version: "2.0.0",
    evidence: "https://github.com/owner/repo/actions/runs/123456",
    attestedBy: "github:owner",
    expires: "2027-03-06",
    ...overrides,
  };
}

describe("registry attestation rules", () => {
  it("accepts a claim whose evidence a reviewer can read", () => {
    expect(validateRegistryEntry(entry([claim()]))).toEqual([]);
  });

  it("rejects an evidence host outside the allowlist", () => {
    const problems = validateRegistryEntry(
      entry([claim({ evidence: "https://evidence.example/run/1" })]),
    );
    expect(problems.join(" ")).toContain("is not an allowed evidence host");
  });

  it("rejects credentials in the evidence URL", () => {
    const problems = registryAttestationProblems(
      entry([claim({ evidence: "https://user:pass@github.com/owner/repo/actions/runs/1" })]),
    );
    expect(problems.join(" ")).toContain("must not carry credentials");
  });

  it("rejects a host root that names nothing in particular", () => {
    const problems = registryAttestationProblems(
      entry([claim({ evidence: "https://github.com/" })]),
    );
    expect(problems.join(" ")).toContain("specific run");
  });

  it("requires a namespaced public handle", () => {
    expect(
      registryAttestationProblems(entry([claim({ attestedBy: "owner" })])).join(" "),
    ).toContain("github:<handle>");
    expect(
      registryAttestationProblems(entry([claim({ attestedBy: "github:owner" })])),
    ).toEqual([]);
  });

  it("rejects a date that looks right but never existed", () => {
    const problems = registryAttestationProblems(entry([claim({ expires: "2026-02-30" })]));
    expect(problems.join(" ")).toContain("real YYYY-MM-DD date");
    expect(
      registryAttestationProblems(entry([claim({ expires: "2028-02-29" })])),
    ).toEqual([]);
  });

  it("rejects an empty version", () => {
    expect(
      registryAttestationProblems(entry([claim({ version: "  " })])).join(" "),
    ).toContain("must not be empty");
  });
});

describe("checkEvidenceUrls", () => {
  it("passes a reachable link and fails one that is gone", async () => {
    const fetchImpl = (async (url: string | URL | Request) =>
      new Response(null, {
        status: String(url).includes("gone") ? 404 : 200,
      })) as unknown as typeof fetch;
    const checks = await checkEvidenceUrls(
      ["https://github.com/owner/repo/actions/runs/1", "https://github.com/owner/gone"],
      { fetch: fetchImpl },
    );
    expect(checks.map((check) => check.verdict)).toEqual(["ok", "fail"]);
    expect(checks[1]?.detail).toContain("does not exist");
  });

  it("warns instead of failing when a host refuses an anonymous probe", async () => {
    const fetchImpl = (async () =>
      new Response(null, { status: 403 })) as unknown as typeof fetch;
    const [check] = await checkEvidenceUrls(["https://github.com/owner/private/runs/1"], {
      fetch: fetchImpl,
    });
    expect(check?.verdict).toBe("warn");
  });

  it("retries with GET when HEAD is not allowed", async () => {
    const methods: string[] = [];
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      methods.push(init?.method ?? "GET");
      return new Response(null, { status: methods.length === 1 ? 405 : 200 });
    }) as unknown as typeof fetch;
    const [check] = await checkEvidenceUrls(["https://www.npmjs.com/package/example"], {
      fetch: fetchImpl,
    });
    expect(methods).toEqual(["HEAD", "GET"]);
    expect(check?.verdict).toBe("ok");
  });

  it("fails a link that never answers, and checks each URL once", async () => {
    const fetchImpl = (async () => {
      throw new Error("timeout");
    }) as unknown as typeof fetch;
    const checks = await checkEvidenceUrls(
      ["https://github.com/owner/repo/actions/runs/1", "https://github.com/owner/repo/actions/runs/1"],
      { fetch: fetchImpl },
    );
    expect(checks).toHaveLength(1);
    expect(checks[0]?.verdict).toBe("fail");
    expect(checks[0]?.detail).toContain("could not be reached");
  });
});
