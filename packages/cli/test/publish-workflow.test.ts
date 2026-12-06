import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * The publish path is the one workflow that can put a package on npm. It must
 * stay manual, default to a dry run, and keep the token scoped to one job.
 */
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<
    string,
    {
      environment?: string;
      permissions?: Record<string, string>;
      steps?: Array<{ name?: string; run?: string; env?: Record<string, string> }>;
    }
  >;
}

const workflow = parse(
  readFileSync(new URL("../../../.github/workflows/publish-cli.yml", import.meta.url), "utf8"),
) as Workflow;
const job = workflow.jobs["publish"];
if (!job) throw new Error("publish-cli.yml has no publish job");

function step(name: string) {
  const found = (job?.steps ?? []).find((candidate) => candidate.name === name);
  if (!found) throw new Error(`publish job has no step named ${name}`);
  return found;
}

describe("CLI publish workflow", () => {
  it("is manual only and defaults to a dry run", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
    const inputs = workflow.on["workflow_dispatch"] as {
      inputs?: Record<string, { default?: boolean }>;
    };
    expect(inputs.inputs?.["dry_run"]?.default).toBe(true);
  });

  it("scopes the token to one environment-protected job", () => {
    expect(job?.environment).toBe("npm");
    expect(workflow.permissions).toEqual({});
    expect(job?.permissions).toEqual({ contents: "read", "id-token": "write" });
  });

  it("refuses to publish the current TypeScript-source package", () => {
    const guard = step("Check the package is publishable").run ?? "";
    expect(guard).toContain("@solid-ground/cli");
    expect(guard).toContain("pkg.private");
    expect(guard).toContain('endsWith(".js")');
    expect(guard).toContain("runtime dependencies");
  });

  it("builds by directory, before #127 changes the package name", () => {
    expect(step("Build the package").run).toBe("pnpm --dir packages/cli build");
  });

  it("uses npm provenance and reads the token only in the publish step", () => {
    const publish = step("Publish");
    expect(publish.run).toContain("npm publish");
    expect(publish.run).toContain("--provenance");
    expect(publish.run).toContain("--dry-run");
    expect(publish.env?.["NODE_AUTH_TOKEN"]).toBe("${{ secrets.NPM_TOKEN }}");
  });
});
