import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The guard runs before the publish step, so its job is to fail on the shapes
 * of `packages/cli/package.json` that would upload something broken. These
 * cases run the script the workflow runs, against fixture packages, so a
 * weakened check fails here instead of in a release job.
 */
const CLI = "packages/cli/scripts/check-publishable.ts";

const publishable = {
  name: "@solid-ground/cli",
  version: "0.1.0",
  private: false,
  bin: { "solid-ground": "dist/index.js" },
  dependencies: {},
};

function run(pkg: unknown): { status: number | null; stdout: string; stderr: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "sg-publish-guard-"));
  const file = path.join(dir, "package.json");
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  const result = spawnSync(process.execPath, ["--import", "tsx", CLI, file], {
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

// Each case spawns Node plus tsx, so a parallel suite can push one past the
// default 5 s even though it takes about a second alone.
describe("publish guard", { timeout: 20_000 }, () => {
  it("accepts the package #127 settled", () => {
    const { status, stdout } = run(publishable);
    expect(status).toBe(0);
    expect(stdout).toContain("@solid-ground/cli is publishable");
  });

  it("refuses an unscoped or differently scoped name", () => {
    for (const name of ["solid-ground", "@someone/cli", undefined]) {
      const { status, stderr } = run({ ...publishable, name });
      expect(status).toBe(1);
      expect(stderr).toContain("::error::");
      expect(stderr).toContain("#127 must settle the scope first");
    }
  });

  it("refuses a private package", () => {
    for (const value of [true, undefined]) {
      const { status, stderr } = run({ ...publishable, private: value });
      expect(status).toBe(1);
      expect(stderr).toContain("is private; remove that only with #127 approved");
    }
  });

  it("refuses a bin that points at source or is missing", () => {
    for (const bin of [
      { "solid-ground": "src/index.ts" },
      { "solid-ground": "dist/index.js", extra: "src/extra.ts" },
      {},
      undefined,
    ]) {
      const { status, stderr } = run({ ...publishable, bin });
      expect(status).toBe(1);
      expect(stderr).toContain("bin must point at built JavaScript");
    }
  });

  it("refuses runtime dependencies", () => {
    const { status, stderr } = run({
      ...publishable,
      dependencies: { "@solid-ground/lockfiles": "workspace:*" },
    });
    expect(status).toBe(1);
    expect(stderr).toContain("runtime dependencies must stay empty");
  });

  it("fails on a missing argument rather than passing by default", () => {
    const result = spawnSync(process.execPath, ["--import", "tsx", CLI], { encoding: "utf8" });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("usage: check-publishable.ts");
  });
});
