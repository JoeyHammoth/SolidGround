import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A draft without a tracking row is a message with nowhere to record its reply,
 * and a tracking row without a draft is a link that goes nowhere. Both docs are
 * hand-edited, so check that they name the same packages and that every row
 * carries one of the statuses the tracker defines.
 */
function doc(name: string): string {
  return readFileSync(new URL(`../../../docs/outreach/${name}`, import.meta.url), "utf8");
}

function draftedPackages(): string[] {
  return [...doc("2026-12-blocked-packages.md").matchAll(/^## \d+\. `([^`]+)`/gm)].map(
    (match) => match[1] ?? "",
  );
}

function trackedPackages(): string[] {
  return doc("TRACKING.md")
    .split("\n")
    .filter((line) => /^\| `[^`]+` \|/.test(line))
    .map((line) => /^\| `([^`]+)` \|/.exec(line)?.[1] ?? "");
}

describe("outreach tracking", () => {
  it("has one tracking row per draft and no stray rows", () => {
    const drafts = draftedPackages();
    expect(drafts.length).toBeGreaterThan(0);
    expect(trackedPackages()).toEqual(drafts);
  });

  it("uses a status the tracker defines", () => {
    const statuses = new Set([
      "not sent",
      "sent",
      "replied",
      "corrected",
      "declined",
      "no reply",
    ]);
    for (const line of doc("TRACKING.md").split("\n")) {
      if (!/^\| `[^`]+` \|/.test(line)) continue;
      const cells = line.split("|").map((cell) => cell.trim());
      const status = cells.at(-2) ?? "";
      expect(statuses.has(status), `unknown status: ${status}`).toBe(true);
    }
  });

  it("does not claim a send without a date", () => {
    for (const line of doc("TRACKING.md").split("\n")) {
      if (!/^\| `[^`]+` \|/.test(line)) continue;
      const cells = line.split("|").map((cell) => cell.trim());
      const sent = cells[4] ?? "";
      const status = cells.at(-2) ?? "";
      if (status !== "not sent") expect(sent).not.toBe("—");
    }
  });
});
