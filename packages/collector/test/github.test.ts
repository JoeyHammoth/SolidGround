import { describe, expect, it, vi } from "vitest";
import {
  createArchiveLookup,
  fetchRepoArchived,
  fetchRepoState,
  githubRepo,
} from "../src/github.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("githubRepo", () => {
  it("resolves https, trailing-slash and .git forms", () => {
    expect(githubRepo("https://github.com/example/lib")).toEqual({ owner: "example", repo: "lib" });
    expect(githubRepo("https://github.com/example/lib/")).toEqual({
      owner: "example",
      repo: "lib",
    });
    expect(githubRepo("https://github.com/example/lib.git")).toEqual({
      owner: "example",
      repo: "lib",
    });
  });

  it("ignores anything that is not a GitHub repository", () => {
    expect(githubRepo(null)).toBeNull();
    expect(githubRepo("https://gitlab.com/example/lib")).toBeNull();
    expect(githubRepo("not a url")).toBeNull();
    expect(githubRepo("https://github.com/example")).toBeNull();
  });
});

describe("fetchRepoArchived", () => {
  it("reads the archived flag with the token", async () => {
    const fetchImpl = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) => json({ archived: true }),
    );
    expect(
      await fetchRepoArchived("https://github.com/example/lib", { token: "t", fetchImpl }),
    ).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as [RequestInfo | URL, RequestInit];
    expect(String(url)).toBe("https://api.github.com/repos/example/lib");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer t");
  });

  it("returns false for a live repository", async () => {
    const fetchImpl = async () => json({ archived: false });
    expect(
      await fetchRepoArchived("https://github.com/example/lib", { token: "t", fetchImpl }),
    ).toBe(false);
  });

  it("stays null when the repository cannot be read", async () => {
    const notFound = async () => json({ message: "Not Found" }, 404);
    expect(
      await fetchRepoArchived("https://github.com/example/missing", {
        token: "t",
        fetchImpl: notFound,
      }),
    ).toBeNull();
    const offline = async () => {
      throw new Error("offline");
    };
    expect(
      await fetchRepoArchived("https://github.com/example/lib", { token: "t", fetchImpl: offline }),
    ).toBeNull();
  });

  it("skips the request without a token", async () => {
    const fetchImpl = vi.fn(async () => json({ archived: true }));
    expect(await fetchRepoArchived("https://github.com/example/lib", { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("fetchRepoState", () => {
  it("names a 404 as missing rather than unavailable", async () => {
    const notFound = async () => json({ message: "Not Found" }, 404);
    expect(
      await fetchRepoState("https://github.com/example/missing", {
        token: "t",
        fetchImpl: notFound,
      }),
    ).toEqual({ status: "missing" });
  });

  it("reports the archived flag of a live repository", async () => {
    const fetchImpl = async () => json({ archived: true });
    expect(
      await fetchRepoState("https://github.com/example/lib", { token: "t", fetchImpl }),
    ).toEqual({ status: "ok", archived: true });
  });

  it("keeps other failures unavailable, with the reason", async () => {
    const limited = async () => json({ message: "rate limited" }, 403);
    expect(
      await fetchRepoState("https://github.com/example/lib", {
        token: "t",
        fetchImpl: limited,
      }),
    ).toEqual({ status: "unavailable", reason: "HTTP 403" });
    expect(
      await fetchRepoState("https://github.com/example/lib", { fetchImpl: limited }),
    ).toEqual({ status: "unavailable", reason: "no token" });
  });
});

describe("createArchiveLookup", () => {
  it("queries a shared monorepo once", async () => {
    const fetchImpl = vi.fn(async () => json({ archived: true }));
    const lookup = createArchiveLookup({ token: "t", fetchImpl });
    expect(await lookup("https://github.com/example/lib")).toBe(true);
    expect(await lookup("https://github.com/example/lib/")).toBe(true);
    expect(await lookup("https://github.com/example/lib.git")).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("returns null for a non-GitHub repository without a request", async () => {
    const fetchImpl = vi.fn(async () => json({ archived: true }));
    const lookup = createArchiveLookup({ token: "t", fetchImpl });
    expect(await lookup("https://gitlab.com/example/lib")).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
