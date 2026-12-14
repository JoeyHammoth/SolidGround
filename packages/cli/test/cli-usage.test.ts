import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * The bin's exit codes are part of its contract: `2` means the invocation was
 * wrong. An input the checker cannot read used to escape as an uncaught throw,
 * so the user got a Node stack trace and exit `1` — the code that means a
 * dependency blocks the upgrade. These cases run the real bin, because that is
 * where the stack trace was visible.
 */
const root = new URL("../../../", import.meta.url).pathname;
const cli = path.join(root, "packages/cli/src/index.ts");
const work = mkdtempSync(path.join(tmpdir(), "solid-ground-usage-"));

afterAll(() => rmSync(work, { recursive: true, force: true }));

function run(args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", cli, ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

function write(name: string, contents: string): string {
  const file = path.join(work, name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, contents);
  return file;
}

/** Every stack frame a throw would print; a usage error prints none. */
const STACK_FRAME = /^\s+at /m;

describe("solid-ground check input errors", () => {
  it("exits 2 and names an unsupported file instead of throwing", () => {
    const result = run(["check", write("unsupported/Cargo.lock", "")]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("unsupported input Cargo.lock");
    expect(result.stderr).toContain("usage: solid-ground check");
    expect(result.stderr).not.toMatch(STACK_FRAME);
  });

  it("exits 2 when the path does not exist", () => {
    const result = run(["check", path.join(work, "missing", "package.json")]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("package.json cannot be read");
    expect(result.stderr).not.toMatch(STACK_FRAME);
  });

  it("exits 2 on a manifest that is not valid JSON", () => {
    const result = run(["check", write("broken/package.json", "{ nope")]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("package.json is not valid JSON");
    expect(result.stderr).not.toMatch(STACK_FRAME);
  });

  it("still exits 0 for a readable manifest with nothing to report", () => {
    const result = run(["check", write("empty/package.json", "{}\n")]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("No tracked Solid packages found");
  });
});
