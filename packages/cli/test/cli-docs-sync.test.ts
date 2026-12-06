import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `packages/cli/README.md` is the npm package page, so its usage block, flags
 * and exit codes are what a reader installs. This runs the source bin and
 * compares the two, so a changed flag or exit code has to be written into the
 * README rather than being promised only by the code.
 */
const CLI = path.resolve(new URL("../src/index.ts", import.meta.url).pathname);
const FIXTURES = path.resolve(new URL("../../../fixtures/dataset", import.meta.url).pathname);

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const source = readFileSync(CLI, "utf8");

const usageLine = /"usage: (solid-ground [^"]+)"/.exec(source)?.[1];
if (!usageLine) throw new Error("index.ts has no `usage:` string");
const USAGE = usageLine;

const documentedUsage = /```text\n([^\n]+)\n```/.exec(readme)?.[1];

function flags(text: string): string[] {
  return [...new Set(text.match(/--[a-z][a-z-]*/g) ?? [])].sort();
}

// The bin runs from the repository root so `--import tsx` resolves; every
// file it is given below is an absolute path.
function run(args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", CLI, ...args], { encoding: "utf8" });
}

function project(dependencies: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), "sg-cli-docs-"));
  writeFileSync(
    path.join(dir, "package.json"),
    `${JSON.stringify({ name: "docs-sync", dependencies }, null, 2)}\n`,
  );
  return dir;
}

const dataset = JSON.parse(readFileSync(path.join(FIXTURES, "index.json"), "utf8")) as Array<{
  name: string;
  status: string;
}>;
const blocked = dataset.find((row) => row.status === "blocked");
if (!blocked) throw new Error("fixture dataset has no blocked package");

// Each case spawns Node plus tsx, so a parallel suite can push one past the
// default 5 s even though it takes about a second alone.
describe("CLI package README", { timeout: 20_000 }, () => {
  it("prints the usage line the README shows", () => {
    expect(documentedUsage).toBe(USAGE);
    const usage = run([]);
    expect(usage.status).toBe(2);
    expect(usage.stdout).toContain(`usage: ${USAGE}`);
  });

  it("documents every flag the bin accepts, and no others", () => {
    // Both sides come from the two files, so neither a new flag nor a stale
    // one can pass by matching a copy of the text.
    expect(flags(readme)).toEqual(flags(USAGE));
    expect(flags(USAGE)).toContain("--data");
  });

  it("documents the exit codes the bin returns", () => {
    // The README sentence wraps, so read it as a paragraph rather than a line.
    const sentence = /The command exits[\s\S]*?\./.exec(readme)?.[0] ?? "";
    const documented = [
      ...new Set(sentence.match(/`([0-2])`/g)?.map((code) => code.replaceAll("`", ""))),
    ].sort();

    const noBlockers = project({});
    const withBlocker = project({ [blocked.name]: "^1.0.0" });
    const observed = [
      run(["check", path.join(noBlockers, "package.json"), "--data", FIXTURES]).status,
      run(["check", path.join(withBlocker, "package.json"), "--data", FIXTURES]).status,
      run([]).status,
    ].map(String);

    expect(observed).toEqual(["0", "1", "2"]);
    expect(documented).toEqual([...new Set(observed)].sort());
  });
});
