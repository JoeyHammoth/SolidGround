import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validatePaths } from "../src/index.js";

const dirs: string[] = [];

async function registry(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "sg-registry-"));
  dirs.push(dir);
  await mkdir(path.join(dir, "registry", "packages"), { recursive: true });
  await writeFile(
    path.join(dir, "registry", "categories.yml"),
    "# configuration, not a package entry\n",
  );
  return dir;
}

function entry(evidence: string): string {
  return [
    'name: "@example/lib"',
    "category: state",
    "tracked: true",
    "attestations:",
    "  - claim: ready",
    '    version: "2.0.0"',
    `    evidence: ${evidence}`,
    "    attestedBy: github:owner",
    "    expires: 2027-03-06",
    "",
  ].join("\n");
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("validatePaths on a registry directory", () => {
  it("accepts an entry whose evidence host is allowed and ignores categories.yml", async () => {
    const dir = await registry();
    await writeFile(
      path.join(dir, "registry", "packages", "example.yml"),
      entry("https://github.com/owner/repo/actions/runs/1"),
    );
    expect(await validatePaths([path.join(dir, "registry")])).toEqual([]);
  });

  it("reports a package entry whose evidence host is not allowed", async () => {
    const dir = await registry();
    await writeFile(
      path.join(dir, "registry", "packages", "example.yml"),
      entry("https://evidence.example/run/1"),
    );
    const failures = await validatePaths([path.join(dir, "registry")]);
    expect(failures.join(" ")).toContain("is not an allowed evidence host");
  });
});
