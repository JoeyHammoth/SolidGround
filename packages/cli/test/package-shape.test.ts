import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface PackageJson {
  bin?: Record<string, string>;
  files?: string[];
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as PackageJson;

describe("CLI package shape", () => {
  it("points bin at the bundled JavaScript", () => {
    expect(pkg.bin?.["solid-ground"]).toBe("./dist/index.js");
  });

  it("ships only the built directory", () => {
    expect(pkg.files).toEqual(["dist"]);
  });

  it("bundles private workspace code instead of depending on it at runtime", () => {
    expect(pkg.dependencies ?? {}).toEqual({});
    expect(pkg.devDependencies?.["esbuild"]).toBeDefined();
    expect(pkg.devDependencies?.["@solid-ground/lockfiles"]).toBe("workspace:*");
  });

  it("builds the bundle before packing", () => {
    expect(pkg.scripts?.["build"]).toBe("node scripts/build.mjs");
    expect(pkg.scripts?.["prepack"]).toBe("pnpm build");
  });
});
