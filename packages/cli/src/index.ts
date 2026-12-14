#!/usr/bin/env node
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { IndexRow } from "@solid-ground/schema";
import { parseDependencies, type PackageJson } from "@solid-ground/lockfiles";

const BLOCKING = new Set(["blocked", "in-progress", "prerelease", "unknown"]);

const USAGE =
  "usage: solid-ground check <package.json|package-lock.json|pnpm-lock.yaml|yarn.lock> [--data <dir>]";

/**
 * A file the checker cannot read is a usage error, not a crash: exit `2` is
 * documented for it, and a Node stack trace both hides the reason and reads as
 * the `1` a blocked dependency returns.
 */
function usageError(message: string): never {
  console.error(`solid-ground: ${message}`);
  console.error(USAGE);
  process.exit(2);
}

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return value ?? fallback;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

/** The bundle ships the index; a source checkout falls back to fixtures. */
function defaultDataDir(): string {
  const bundled = fileURLToPath(new URL("./index.json", import.meta.url));
  return existsSync(bundled) ? path.dirname(bundled) : "fixtures/dataset";
}

function statusLabel(row: IndexRow | undefined): string {
  if (!row) return "not tracked";
  return row.isArchived ? `${row.status} (archived)` : row.status;
}

function markdownRow(name: string, range: string, row: IndexRow | undefined): string {
  const fix = row?.solid2Version ? `\`${row.solid2Version}\`` : "-";
  const probed = row?.smokeTarget
    ? `\`${row.smokeTarget}\``
    : row?.smokeTarget === null && row.smokeAt
      ? "root"
      : "—";
  return `| \`${name}\` | \`${range}\` | ${statusLabel(row)} | ${fix} | ${probed} |`;
}

async function main(): Promise<void> {
  // `pnpm run check:app -- <file>` inserts a literal separator; ignore it so
  // both invocation styles name the same input.
  const [command, input] = process.argv.slice(2).filter((value) => value !== "--");
  if (command !== "check" || !input) {
    console.log(USAGE);
    process.exit(2);
  }

  const dataDir = path.resolve(arg("data", defaultDataDir()));
  const index = await readJson<IndexRow[]>(path.join(dataDir, "index.json"));
  const byName = new Map(index.map((row) => [row.name, row]));
  const file = path.resolve(input);
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    usageError(`${path.basename(file)} cannot be read; check the path`);
  }
  let deps: Map<string, string>;
  try {
    deps = parseDependencies(file, text);
  } catch (error) {
    if (error instanceof SyntaxError) usageError(`${path.basename(file)} is not valid JSON`);
    usageError(error instanceof Error ? error.message : String(error));
  }
  const parsed =
    path.basename(file) === "package.json" ? (JSON.parse(text) as PackageJson) : {};

  const tracked = [...deps.entries()].filter(([name]) => byName.has(name));

  const blocking = tracked.filter(([name]) => {
    const row = byName.get(name);
    return row ? BLOCKING.has(row.status) : false;
  });

  const untrackedSolid = [...deps.keys()].filter(
    (name) => (name === "solid-js" || name.startsWith("@solidjs/")) && !byName.has(name),
  );

  console.log(`# Solid Ground report for ${parsed.name ?? path.basename(file)}\n`);
  console.log(`Checked ${tracked.length} tracked Solid-related dependencies.\n`);
  if (tracked.length === 0) {
    console.log("No tracked Solid packages found. Is this a SolidJS project?\n");
  }

  const ready = tracked.filter(([name]) => byName.get(name)?.status === "ready");
  if (ready.length > 0) {
    console.log("## Ready\n");
    console.log("| Package | Declared | Status | Solid 2 version | Probed |");
    console.log("| --- | --- | --- | --- | --- |");
    for (const [name, range] of ready) console.log(markdownRow(name, range, byName.get(name)));
    console.log("");
  }

  if (blocking.length > 0) {
    console.log("## Blocking the upgrade\n");
    console.log("| Package | Declared | Status | Solid 2 version | Probed |");
    console.log("| --- | --- | --- | --- | --- |");
    for (const [name, range] of blocking) console.log(markdownRow(name, range, byName.get(name)));
    console.log("");
    console.log(
      `Upgrade order: build tooling first, then ready libraries, then prerelease lines. See https://docs.solidjs.com/migration/from-solid-1`,
    );
  }

  if (tracked.length > 0) {
    console.log(
      "`Probed` is the subpath the sandbox imported; `root` means the package root passed; — means no sandboxed pass.",
    );
  }

  if (untrackedSolid.length > 0) {
    console.log("\n## Not tracked\n");
    console.log(untrackedSolid.map((name) => `- \`${name}\``).join("\n"));
    console.log(
      "\nAdd a package: https://github.com/JoeyHammoth/SolidGround/issues/new?template=add-package.yml",
    );
  }

  if (blocking.length > 0) process.exitCode = 1;
}

// This file is the bin entrypoint. A filename check here breaks the installed
// package: npm runs the `.bin/solid-ground` shim, so argv[1] has no `.js`
// suffix and the CLI would exit 0 without doing anything.
await main();
