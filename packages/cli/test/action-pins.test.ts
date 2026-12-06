import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A tag is mutable. Every action in a workflow must name a full commit, with a
 * version comment so Dependabot can update the pin. Local reusable workflows
 * (`./…`) are exempt because they are this repository's own commit.
 */
const dir = new URL("../../../.github/workflows/", import.meta.url);
const files = readdirSync(dir).filter((name) => name.endsWith(".yml"));

function usesLines(file: string): string[] {
  return readFileSync(new URL(file, dir), "utf8")
    .split("\n")
    .filter((line) => /^\s*(?:-\s+)?uses:/.test(line));
}

describe("action pins", () => {
  it("finds the workflows", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  for (const file of files) {
    it(`${file} pins every external action to a commit`, () => {
      for (const line of usesLines(file)) {
        const value = line.replace(/^\s*(?:-\s+)?uses:\s*/, "").split(/\s+#\s*/)[0]?.trim() ?? "";
        if (value.startsWith("./")) continue;
        const match = /^([^@]+)@([0-9a-f]{40})$/.exec(value);
        expect(match, `${file}: action not SHA-pinned: ${line.trim()}`).not.toBeNull();
        expect(line, `${file}: pin has no version comment: ${line.trim()}`).toMatch(
          /# v\d+\.\d+\.\d+/,
        );
      }
    });
  }

  it("lints workflow changes with a pinned actionlint", () => {
    const lint = readFileSync(new URL("workflow-lint.yml", dir), "utf8");
    expect(lint).toContain("raven-actions/actionlint@b2c081142d48083ced1b35912160cab58b91b816 # v2.3.0");
  });
});
