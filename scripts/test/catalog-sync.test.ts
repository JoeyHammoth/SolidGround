import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  catalogProblems,
  type CoverageCatalog,
} from "../../packages/schema/src/catalog.js";
import { PAGE_HEADERS, curlHtml, fetchHtml } from "../catalog-sync.js";
import {
  applyResolutions,
  avoidDuplicateCatalogPackages,
  catalogDrift,
  familyFor,
  mergeCatalog,
  nextCatalogVersion,
  normalizeRepository,
  parseEcosystemHtml,
  plausibilityProblem,
  proposeRegistryEntry,
  registryCategory,
  withProposedTracked,
  registryFileName,
  resolveProject,
  type PageProject,
  type ProjectResolution,
} from "../lib/ecosystem.js";

const html = readFileSync(new URL("./fixtures/ecosystem.html", import.meta.url), "utf8");

const catalog: CoverageCatalog = {
  version: "2026.12.1",
  source: "https://www.solidjs.com/ecosystem/",
  retrievedAt: "2026-12-11",
  projects: 1,
  counts: { tracked: 0, candidate: 1, superseded: 0, "out-of-scope": 0, "catalog-only": 0 },
  entries: [
    {
      title: "solid-dnd",
      url: "https://github.com/thisbeyond/solid-dnd",
      pageCategories: ["Primitives", "Add Ons"],
      npm: ["@thisbeyond/solid-dnd"],
      disposition: "candidate",
    },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function fakeFetch(
  routes: Record<string, unknown>,
): { fetchImpl: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const key = Object.keys(routes).find((candidate) => url.includes(candidate));
    if (!key) return json({ error: "not found" }, 404);
    const value = routes[key];
    return value instanceof Response ? value : json(value);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const project: PageProject = {
  title: "solid-dnd",
  url: "https://github.com/thisbeyond/solid-dnd",
  categories: ["Primitives", "Add Ons"],
  description: "A lightweight drag and drop toolkit for Solid.",
};

const solidPackument = {
  name: "solid-dnd",
  "dist-tags": { latest: "0.7.5" },
  repository: { url: "git+https://github.com/thisbeyond/solid-dnd.git" },
  versions: { "0.7.5": { peerDependencies: { "solid-js": "^1.5" } } },
};

const resolver: ProjectResolution = {
  npm: ["solid-dnd"],
  disposition: "candidate",
  reason: null,
  packageName: "solid-dnd",
};

describe("ecosystem page parser", () => {
  it("merges repeated cards by URL and keeps every category", () => {
    const projects = parseEcosystemHtml(html);
    expect(projects).toHaveLength(2);
    expect(projects[0]).toMatchObject({
      title: "solid-dnd",
      url: "https://github.com/thisbeyond/solid-dnd",
      categories: ["Primitives", "Add Ons"],
      description: "A lightweight drag and drop toolkit for Solid.",
    });
  });

  it("ignores headings outside a known category section", () => {
    const urls = parseEcosystemHtml(html).map((item) => item.url);
    expect(urls).not.toContain("https://example.com/ignored");
    expect(urls).not.toContain("https://example.com/no-section");
  });
});

describe("catalog drift", () => {
  it("reports additions, removals and category changes", () => {
    const drift = catalogDrift(catalog, [
      { ...project, categories: ["Primitives"] },
      { title: "terracotta", url: "https://github.com/lxsmnsyc/terracotta", categories: ["UI"], description: null },
    ]);
    expect(drift.added.map((item) => item.title)).toEqual(["terracotta"]);
    expect(drift.removed).toEqual([]);
    expect(drift.changed).toHaveLength(1);
    expect(drift.changed[0]?.after).toEqual(["Primitives"]);
  });

  it("reports a project that disappeared from the page", () => {
    const drift = catalogDrift(catalog, [
      { title: "terracotta", url: "https://github.com/lxsmnsyc/terracotta", categories: ["UI"], description: null },
    ]);
    expect(drift.removed.map((entry) => entry.title)).toEqual(["solid-dnd"]);
  });
});

describe("catalog merge", () => {
  it("keeps human decisions and adds new projects as unresolved scope", () => {
    const merged = mergeCatalog(catalog, [
      { ...project, categories: ["Primitives"] },
      { title: "terracotta", url: "https://github.com/lxsmnsyc/terracotta", categories: ["UI"], description: null },
    ], { version: "2026.12.2", retrievedAt: "2026-12-18" });

    const dnd = merged.entries.find((entry) => entry.title === "solid-dnd");
    expect(dnd?.disposition).toBe("candidate");
    expect(dnd?.npm).toEqual(["@thisbeyond/solid-dnd"]);
    expect(dnd?.pageCategories).toEqual(["Primitives"]);

    const added = merged.entries.find((entry) => entry.title === "terracotta");
    expect(added).toMatchObject({
      disposition: "catalog-only",
      npm: [],
      reason: "new page project; npm package not resolved yet",
    });
    expect(merged.projects).toBe(2);
    expect(merged.version).toBe("2026.12.2");
    expect(merged.entries.map((entry) => entry.title)).toEqual(["solid-dnd", "terracotta"]);
  });

  it("preserves a human link override when the page url still matches", () => {
    const withLink: CoverageCatalog = {
      ...catalog,
      entries: [{ ...catalog.entries[0]!, link: "https://www.npmjs.com/package/solid-dnd" }],
    };
    const merged = mergeCatalog(withLink, [project], {
      version: "2026.12.2",
      retrievedAt: "2026-12-18",
    });
    expect(merged.entries[0]?.url).toBe(project.url);
    expect(merged.entries[0]?.link).toBe("https://www.npmjs.com/package/solid-dnd");
  });

  it("drops entries that are no longer on the page", () => {
    const merged = mergeCatalog(catalog, [], { version: "2026.12.2", retrievedAt: "2026-12-18" });
    expect(merged.entries).toEqual([]);
    expect(merged.projects).toBe(0);
  });

  it("applies a resolution and clears the unresolved reason", () => {
    const merged = mergeCatalog(catalog, [
      { title: "terracotta", url: "https://github.com/lxsmnsyc/terracotta", categories: ["UI"], description: null },
    ], { version: "2026.12.2", retrievedAt: "2026-12-18" });
    const resolved = applyResolutions(
      merged,
      new Map([
        [
          "https://github.com/lxsmnsyc/terracotta",
          { npm: ["terracotta"], disposition: "candidate", reason: null, packageName: "terracotta" },
        ],
      ]),
    );
    const entry = resolved.entries.find((item) => item.title === "terracotta");
    expect(entry?.disposition).toBe("candidate");
    expect(entry?.npm).toEqual(["terracotta"]);
    expect(entry?.reason).toBeUndefined();
    expect(resolved.counts.candidate).toBe(1);
    expect(resolved.counts["catalog-only"]).toBe(0);
  });
});

describe("page guards", () => {
  it("rejects a page that parsed too few projects", () => {
    expect(plausibilityProblem(99, 156, 0)).toContain("expected at least 100");
    expect(plausibilityProblem(100, 156, 0)).toBeNull();
  });

  it("rejects a removal above 20% unless explicitly allowed", () => {
    expect(plausibilityProblem(136, 156, 31)).toBeNull();
    expect(plausibilityProblem(124, 156, 32)).toContain("would remove 32 of 156");
    expect(plausibilityProblem(156, 0, 0)).toBeNull();
  });
});

describe("catalog versions", () => {
  it("increments the current month and restarts in a new month", () => {
    expect(nextCatalogVersion("2026.12.1", new Date("2026-12-18T00:00:00Z"))).toBe("2026.12.2");
    expect(nextCatalogVersion("2026.12.9", new Date("2026-12-18T00:00:00Z"))).toBe("2026.12.10");
    expect(nextCatalogVersion("2026.12.9", new Date("2027-01-04T00:00:00Z"))).toBe("2027.01.1");
  });
});

describe("npm resolution", () => {
  it("resolves an exact package name with a Solid dependency", async () => {
    const { fetchImpl } = fakeFetch({ "registry.npmjs.org/solid-dnd": solidPackument });
    const result = await resolveProject(project, { fetchImpl, registryNames: new Set() });
    expect(result).toMatchObject({ npm: ["solid-dnd"], disposition: "candidate", packageName: "solid-dnd" });
  });

  it("resolves a scoped adapter by repository match", async () => {
    const { fetchImpl } = fakeFetch({
      "/-/v1/search": {
        objects: [
          {
            package: {
              name: "@thisbeyond/solid-dnd",
              links: { repository: "https://github.com/thisbeyond/solid-dnd" },
            },
          },
        ],
      },
      "@thisbeyond%2Fsolid-dnd": {
        ...solidPackument,
        name: "@thisbeyond/solid-dnd",
      },
    });
    const result = await resolveProject(project, { fetchImpl, registryNames: new Set() });
    expect(result).toMatchObject({
      npm: ["@thisbeyond/solid-dnd"],
      disposition: "candidate",
    });
  });

  it("marks an existing registry package as tracked", async () => {
    const { fetchImpl } = fakeFetch({ "registry.npmjs.org/solid-dnd": solidPackument });
    const result = await resolveProject(project, {
      fetchImpl,
      registryNames: new Set(["solid-dnd"]),
    });
    expect(result.disposition).toBe("tracked");
  });

  it("reports a package with no Solid dependency as out of scope", async () => {
    const { fetchImpl } = fakeFetch({
      "registry.npmjs.org/solid-dnd": {
        ...solidPackument,
        versions: { "0.7.5": {} },
      },
    });
    const result = await resolveProject(project, { fetchImpl, registryNames: new Set() });
    expect(result).toMatchObject({
      npm: ["solid-dnd"],
      disposition: "out-of-scope",
      reason: "latest version declares no solid-js dependency",
    });
  });

  it("leaves an unresolved project as catalog-only", async () => {
    const { fetchImpl } = fakeFetch({});
    const result = await resolveProject(project, { fetchImpl, registryNames: new Set() });
    expect(result).toMatchObject({
      npm: [],
      disposition: "catalog-only",
      reason: "npm search failed; no package resolved",
    });
  });
});

describe("registry proposals", () => {
  it("maps page categories and scopes to registry values", () => {
    expect(registryCategory(["Primitives", "Add Ons"])).toBe("primitives");
    expect(registryCategory(["Data Visualization"])).toBe("other");
    expect(familyFor("@tanstack/solid-query")).toBe("tanstack");
    expect(familyFor("@solidjs/router")).toBeNull();
    expect(familyFor("solid-dnd")).toBeNull();
    expect(registryFileName("@tanstack/solid-query")).toBe("tanstack-solid-query.yml");
  });

  it("proposes a tracked registry file only for a resolved candidate", () => {
    const proposal = proposeRegistryEntry(project, resolver);
    expect(proposal).toMatchObject({
      name: "solid-dnd",
      file: "solid-dnd.yml",
    });
    expect(proposal?.data).toMatchObject({
      name: "solid-dnd",
      category: "primitives",
      tracked: true,
      family: null,
      notes: "A lightweight drag and drop toolkit for Solid.",
    });
    expect(proposeRegistryEntry(project, { ...resolver, disposition: "catalog-only" })).toBeNull();
  });

  it("marks a row tracked when its registry file is part of the proposal", () => {
    const proposal = proposeRegistryEntry(project, resolver);
    expect(proposal).not.toBeNull();
    const effective = withProposedTracked(
      new Map([[project.url, { ...resolver, disposition: "candidate" }]]),
      proposal ? [proposal] : [],
    );
    expect(effective.get(project.url)?.disposition).toBe("tracked");
    expect(effective.get(project.url)?.npm).toEqual(["solid-dnd"]);
  });

  it("does not add a second row for a package proposed twice in one run", () => {
    const duplicate = avoidDuplicateCatalogPackages(
      { ...catalog, entries: [] },
      new Map([
        ["https://example.com/one", { npm: ["solid-dnd"], disposition: "candidate", reason: null, packageName: "solid-dnd" }],
        ["https://example.com/two", { npm: ["solid-dnd"], disposition: "candidate", reason: null, packageName: "solid-dnd" }],
      ]),
    );
    expect(duplicate.get("https://example.com/one")?.disposition).toBe("candidate");
    expect(duplicate.get("https://example.com/two")).toMatchObject({
      npm: [],
      disposition: "catalog-only",
      reason: "npm package solid-dnd is already catalogued at https://example.com/one",
    });
  });

  it("does not add a second catalog row for an already-catalogued package", () => {
    const duplicate = avoidDuplicateCatalogPackages(
      catalog,
      new Map([
        [
          "https://example.com/another-solid-dnd",
          { npm: ["@thisbeyond/solid-dnd"], disposition: "candidate", reason: null, packageName: "@thisbeyond/solid-dnd" },
        ],
      ]),
    );
    expect(duplicate.get("https://example.com/another-solid-dnd")).toMatchObject({
      npm: [],
      disposition: "catalog-only",
      reason: "npm package @thisbeyond/solid-dnd is already catalogued at https://github.com/thisbeyond/solid-dnd",
    });
  });

  it("produces a catalog that reconciles with its registry proposal", () => {
    const merged = mergeCatalog(catalog, [project], {
      version: "2026.12.2",
      retrievedAt: "2026-12-18",
    });
    const proposal = proposeRegistryEntry(project, resolver);
    const effective = withProposedTracked(
      new Map([[project.url, { ...resolver, disposition: "candidate" }]]),
      proposal ? [proposal] : [],
    );
    const next = applyResolutions(merged, effective);
    expect(catalogProblems(next, [{ name: "solid-dnd", family: null }])).toEqual([]);
  });

  it("normalises GitHub repository URLs for matching", () => {
    expect(normalizeRepository("git+https://github.com/Example/Lib.git")).toBe(
      "https://github.com/example/lib",
    );
    expect(normalizeRepository("https://github.com/example/lib/tree/main/packages/solid")).toBe(
      "https://github.com/example/lib",
    );
  });
});

describe("the page fetch", () => {
  const url = "https://www.solidjs.com/ecosystem/";
  const page = '<html><body id="ecosystem">ok</body></html>';
  const noCurl = async (): Promise<string> => {
    throw new Error("curl should not be needed");
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("retries with browser headers when the bot user agent is refused", async () => {
    const agents: string[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      agents.push(String((init.headers as Record<string, string>)["user-agent"]));
      return agents.length === 1
        ? new Response("forbidden", { status: 403 })
        : new Response(page, { status: 200 });
    }) as unknown as typeof fetch;

    await expect(fetchHtml(url, { fetchImpl, curl: noCurl })).resolves.toBe(page);
    expect(agents).toEqual(PAGE_HEADERS.map((headers) => headers["user-agent"]));
    expect(agents[1]).toMatch(/^Mozilla\/5\.0/);
  });

  it("falls back to curl when fetch is refused outright", async () => {
    const fetchMock = vi.fn(async () => new Response("forbidden", { status: 403 }));
    const curl = vi.fn(async () => page);

    await expect(
      fetchHtml(url, { fetchImpl: fetchMock as unknown as typeof fetch, curl }),
    ).resolves.toBe(page);
    expect(fetchMock).toHaveBeenCalledTimes(PAGE_HEADERS.length);
    expect(curl).toHaveBeenCalledWith(url);
  });

  it("fails loudly when curl is blocked too", async () => {
    const fetchMock = vi.fn(async () => new Response("forbidden", { status: 403 }));
    const curl = vi.fn(async () => {
      throw new Error("curl: (22) The requested URL returned error: 403");
    });

    await expect(
      fetchHtml(url, { fetchImpl: fetchMock as unknown as typeof fetch, curl }),
    ).rejects.toThrow(/returned 403, and the curl fallback failed[\s\S]*--html/);
  });

  it("does not retry or fall back on an error that is not a refusal", async () => {
    const fetchMock = vi.fn(async () => new Response("gone", { status: 410 }));
    const curl = vi.fn(async () => page);

    await expect(
      fetchHtml(url, { fetchImpl: fetchMock as unknown as typeof fetch, curl }),
    ).rejects.toThrow(/returned 410/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(curl).not.toHaveBeenCalled();
  });
});

describe("the curl fallback", () => {
  it("returns the body of a served page", async () => {
    const { createServer } = await import("node:http");
    const server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "text/html" });
      response.end('<html><body id="ecosystem">from curl</body></html>');
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (typeof address === "string" || address === null) throw new Error("no port");

    try {
      await expect(curlHtml(`http://127.0.0.1:${address.port}/ecosystem/`)).resolves.toContain(
        "from curl",
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
