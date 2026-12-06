#!/usr/bin/env node
import { readFileSync } from "node:fs";

/**
 * The publish guard for `publish-cli.yml`, kept in a script so it can be run
 * against fixtures. It refuses a package that would be published as something
 * npm cannot install or Node cannot run: the scope #127 settled, not private,
 * a bin pointing at built JavaScript, and no runtime dependencies. The build
 * bundles the private workspace packages, so any dependency left behind is
 * either a `workspace:*` specifier npm rewrites to a 404 or a duplicate copy
 * of the bundle.
 */
interface PackageJson {
  name?: string;
  private?: boolean;
  bin?: Record<string, string>;
  dependencies?: Record<string, string>;
}

function problems(pkg: PackageJson): string[] {
  const found: string[] = [];
  if (pkg.name !== "@solid-ground/cli") {
    found.push(`packages/cli is named ${pkg.name ?? "(unnamed)"}; #127 must settle the scope first`);
  }
  if (pkg.private !== false) {
    found.push("packages/cli is private; remove that only with #127 approved");
  }
  const bins = Object.values(pkg.bin ?? {});
  if (bins.length === 0 || bins.some((file) => !file.endsWith(".js"))) {
    found.push("bin must point at built JavaScript, not TypeScript source");
  }
  if (Object.keys(pkg.dependencies ?? {}).length > 0) {
    found.push("runtime dependencies must stay empty; the build bundles workspace code");
  }
  return found;
}

const file = process.argv[2];
if (!file) {
  console.error("usage: check-publishable.ts packages/cli/package.json");
  process.exit(2);
}

const pkg = JSON.parse(readFileSync(file, "utf8")) as PackageJson;
const found = problems(pkg);

// GitHub renders `::error::` as an annotation on the run, next to the failure.
for (const problem of found) console.error(`::error::${problem}`);
if (found.length > 0) process.exit(1);

console.log(`${pkg.name ?? "package"} is publishable`);
