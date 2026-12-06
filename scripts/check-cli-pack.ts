import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { x as extractTar } from "tar";

/**
 * A publish dry run that does more than print the file list: pack the CLI,
 * install the tarball into an empty project and run the linked bin. This is
 * what catches a broken `files` list, a missing shebang, or a runtime import
 * that only resolves inside the workspace.
 */
const packDir = path.resolve(process.argv[2] ?? ".tmp/cli-pack");
rmSync(packDir, { recursive: true, force: true });
mkdirSync(packDir, { recursive: true });

execFileSync("pnpm", ["--dir", "packages/cli", "pack", "--pack-destination", packDir], {
  stdio: "inherit",
});

const tarballs = readdirSync(packDir).filter((file) => file.endsWith(".tgz"));
if (tarballs.length !== 1) {
  throw new Error(`expected one tarball in ${packDir}, found ${tarballs.length}`);
}
const tarball = path.join(packDir, tarballs[0]!);

const work = mkdtempSync(path.join(tmpdir(), "solid-ground-pack-"));
try {
  const extracted = path.join(work, "extracted");
  mkdirSync(extracted);
  await extractTar({ file: tarball, cwd: extracted });

  const packageDir = path.join(extracted, "package");
  const pkg = JSON.parse(readFileSync(path.join(packageDir, "package.json"), "utf8")) as {
    bin?: Record<string, string>;
  };
  const bin = Object.values(pkg.bin ?? {})[0];
  if (!bin) throw new Error("packed package has no bin");
  const target = path.join(packageDir, bin);
  const source = readFileSync(target, "utf8");
  if (!source.startsWith("#!/usr/bin/env node")) {
    throw new Error(`${bin} does not start with a node shebang`);
  }
  const entries = readdirSync(packageDir);
  if (entries.includes("src")) {
    throw new Error("packed package contains TypeScript source");
  }
  for (const required of ["README.md", "LICENSE"]) {
    if (!entries.includes(required)) throw new Error(`packed package has no ${required}`);
  }

  const project = path.join(work, "project");
  mkdirSync(project);
  writeFileSync(path.join(project, "package.json"), '{"name":"cli-pack-check","private":true}\n');
  execFileSync("npm", ["install", tarball, "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: project,
    stdio: "inherit",
  });

  const linked = path.join(project, "node_modules", ".bin", "solid-ground");
  const run = spawnSync(linked, [], { encoding: "utf8" });
  if (run.status !== 2 || !run.stdout.includes("usage: solid-ground check")) {
    throw new Error(
      `installed bin did not print usage: status=${run.status} stdout=${JSON.stringify(run.stdout)} stderr=${JSON.stringify(run.stderr)}`,
    );
  }

  console.log(`packed, installed and ran ${tarballs[0]} (${source.length} bytes)`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
