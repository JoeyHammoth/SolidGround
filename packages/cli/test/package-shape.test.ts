import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface PackageJson {
  name?: string;
  private?: boolean;
  repository?: { type?: string; url?: string; directory?: string };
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
  it("uses the scope decided in #127", () => {
    expect(pkg.name).toBe("@solid-ground/cli");
    expect(pkg.private).toBe(false);
  });

  it("names the repository npm provenance will match", () => {
    expect(pkg.repository?.url).toBe("git+https://github.com/JoeyHammoth/SolidGround.git");
    expect(pkg.repository?.directory).toBe("packages/cli");
  });

  it("points bin at the bundled JavaScript", () => {
    expect(pkg.bin?.["solid-ground"]).toBe("dist/index.js");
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
