import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The unscoped `solid-ground` npm name belongs to an unrelated package. A
 * future docs edit must not turn a warning back into an install instruction.
 * Every mention in tracked Markdown has to be a negation, and the README has to
 * point at the decision that owns the actual release.
 */
const root = new URL("../../../", import.meta.url).pathname;

/** Tracked Markdown only: untracked notes are not published docs. */
function markdownFiles(): string[] {
  return execFileSync("git", ["ls-files", "*.md"], { cwd: root, encoding: "utf8" })
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((file) => path.join(root, file));
}

describe("CLI install docs", () => {
  it("only mentions npx solid-ground as something not to run", () => {
    const offenders: string[] = [];
    for (const file of markdownFiles()) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, index) => {
        if (!line.includes("npx solid-ground")) return;
        if (/\b(not|never|unrelated|do not|must not)\b/i.test(line)) return;
        offenders.push(`${path.relative(root, file)}:${index + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("gives the README the scoped install command once the package is published", () => {
    const readme = readFileSync(path.join(root, "README.md"), "utf8");
    expect(readme).toContain("npx @solid-ground/cli check package.json");
    expect(readme).toContain("0007-cli-package-scope.md");
  });

  it("gives the CLI README the scoped install command", () => {
    const readme = readFileSync(path.join(root, "packages/cli/README.md"), "utf8");
    expect(readme).toContain("npx @solid-ground/cli check package.json");
    expect(readme).not.toMatch(/pending/i);
  });

  it("gives support a runnable clone-local command", () => {
    const support = readFileSync(path.join(root, "SUPPORT.md"), "utf8");
    expect(support).toContain("pnpm check:app package.json");
  });
});
