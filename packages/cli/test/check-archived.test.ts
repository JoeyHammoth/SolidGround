import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The check report has no column for repository state, so an archived upstream
 * has to be visible in the status cell; otherwise a reader sees `ready` and
 * misses that no further release is coming.
 */
const CLI = path.resolve(new URL("../src/index.ts", import.meta.url).pathname);

describe("archived upstream in the check report", { timeout: 20_000 }, () => {
  it("marks an archived package in the status column", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "sg-cli-archived-"));
    writeFileSync(
      path.join(dir, "index.json"),
      `${JSON.stringify(
        [
          {
            name: "archived-lib",
            status: "ready",
            confidence: ["D"],
            verified: false,
            solid2Version: "2.0.0",
            category: "state",
            family: null,
            downloadsWeekly: null,
            checkedAt: "2026-12-14T00:00:00Z",
            isArchived: true,
          },
        ],
        null,
        2,
      )}\n`,
    );
    writeFileSync(
      path.join(dir, "package.json"),
      `${JSON.stringify({ name: "archived-app", dependencies: { "archived-lib": "^1.0.0" } }, null, 2)}\n`,
    );

    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        CLI,
        "check",
        path.join(dir, "package.json"),
        "--data",
        dir,
      ],
      { encoding: "utf8" },
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("| `archived-lib` | `^1.0.0` | ready (archived) |");
  });
});
