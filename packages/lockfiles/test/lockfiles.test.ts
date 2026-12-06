import { describe, expect, it } from "vitest";
import {
  dependenciesOf,
  fromNpmLock,
  fromPnpmLock,
  fromYarnLock,
  parseDependencies,
  parseInput,
} from "../src/index.js";

describe("package.json", () => {
  it("merges dependency groups", () => {
    const deps = dependenciesOf({
      dependencies: { "@solidjs/router": "^2.0.0" },
      devDependencies: { "vite-plugin-solid": "^1.0.0" },
      peerDependencies: { "solid-js": "^1.9.0" },
    });
    expect([...deps]).toEqual([
      ["@solidjs/router", "^2.0.0"],
      ["vite-plugin-solid", "^1.0.0"],
      ["solid-js", "^1.9.0"],
    ]);
  });
});

describe("npm lockfile", () => {
  it("reads names from nested install paths", () => {
    const deps = fromNpmLock({
      packages: {
        "": { version: "1.0.0" },
        "node_modules/@solidjs/router": { version: "0.15.0" },
        "node_modules/a/node_modules/solid-js": { version: "1.9.3" },
        "node_modules/no-version": {},
      },
    });
    expect([...deps]).toEqual([
      ["@solidjs/router", "0.15.0"],
      ["solid-js", "1.9.3"],
    ]);
  });
});

describe("pnpm lockfile", () => {
  it("reads v9 keys and drops peer suffixes", () => {
    const deps = fromPnpmLock(`
lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      solid-js:
        specifier: ^1.9.3
        version: 1.9.3
packages:
  solid-js@1.9.3:
    resolution: {integrity: sha512-x}
  '@tanstack/solid-query@5.0.0(solid-js@1.9.3)':
    resolution: {integrity: sha512-y}
snapshots:
  solid-js@1.9.3: {}
`);
    expect([...deps]).toEqual([
      ["solid-js", "1.9.3"],
      ["@tanstack/solid-query", "5.0.0"],
    ]);
  });

  it("reads v6 path keys and keeps importer-only names", () => {
    const deps = fromPnpmLock(`
lockfileVersion: 6.0
importers:
  .:
    devDependencies:
      typescript:
        specifier: ^5.0.0
        version: 5.0.0
packages:
  /@solid-primitives/storage/4.0.0:
    resolution: {integrity: sha512-z}
  /vite-plugin-solid/2.11.0:
    resolution: {integrity: sha512-w}
`);
    expect(deps.get("@solid-primitives/storage")).toBe("4.0.0");
    expect(deps.get("vite-plugin-solid")).toBe("2.11.0");
    expect(deps.get("typescript")).toBe("5.0.0");
  });
});

describe("yarn lockfile", () => {
  it("reads classic selector blocks, including a shared header", () => {
    const deps = fromYarnLock(`
# yarn lockfile v1

"@solidjs/router@^0.15.0", "@solidjs/router@^0.15.1":
  version "0.15.2"
  resolved "https://registry.yarnpkg.com/x"

solid-js@^1.9.0:
  version "1.9.3"
`);
    expect(deps.get("@solidjs/router")).toBe("0.15.2");
    expect(deps.get("solid-js")).toBe("1.9.3");
  });

  it("reads berry metadata and npm selectors", () => {
    const deps = fromYarnLock(`
__metadata:
  version: 8
  cacheKey: 10c0

"@kobalte/core@npm:^0.13.0":
  version: 0.13.14
  resolution: "@kobalte/core@npm:0.13.14"

"local@workspace:.":
  version: 0.0.0-use.local
`);
    expect(deps.get("@kobalte/core")).toBe("0.13.14");
    expect(deps.get("local")).toBe("0.0.0-use.local");
  });
});

describe("parseDependencies", () => {
  it("selects the parser by filename", () => {
    expect(
      [...parseDependencies("/tmp/package.json", JSON.stringify({ dependencies: { a: "^1" } }))],
    ).toEqual([["a", "^1"]]);
    expect([...parseDependencies("/tmp/pnpm-lock.yaml", "lockfileVersion: 9.0\npackages:\n  a@1.0.0: {}\n")]).toEqual([
      ["a", "1.0.0"],
    ]);
    expect(
      [...parseDependencies("/tmp/yarn.lock", 'a@^1.0.0:\n  version "1.2.3"\n')],
    ).toEqual([["a", "1.2.3"]]);
  });

  it("names an unsupported file instead of guessing", () => {
    expect(() => parseDependencies("/tmp/Cargo.lock", "")).toThrow(/unsupported input Cargo\.lock/);
  });
});

describe("parseInput", () => {
  it("recognises a manifest and keeps its name", () => {
    const parsed = parseInput(JSON.stringify({ name: "my-app", dependencies: { a: "^1" } }));
    expect(parsed.file).toBe("package.json");
    expect(parsed.name).toBe("my-app");
    expect([...parsed.deps]).toEqual([["a", "^1"]]);
  });

  it("recognises an npm lockfile before the manifest it resembles", () => {
    const parsed = parseInput(
      JSON.stringify({ lockfileVersion: 3, packages: { "node_modules/a": { version: "1.2.3" } } }),
    );
    expect(parsed.file).toBe("package-lock.json");
    expect([...parsed.deps]).toEqual([["a", "1.2.3"]]);
  });

  it("recognises pnpm and both Yarn layouts from their headers", () => {
    expect(parseInput("lockfileVersion: '9.0'\npackages:\n  a@1.0.0: {}\n").file).toBe("pnpm-lock.yaml");
    expect(parseInput('a@^1.0.0:\n  version "1.2.3"\n').file).toBe("yarn.lock");
    expect(parseInput("__metadata:\n  version: 8\n").file).toBe("yarn.lock");
  });

  it("explains what it accepts instead of guessing", () => {
    expect(() => parseInput("name: Cargo\n")).toThrow(/paste package\.json/);
    expect(() => parseInput("   ")).toThrow(/empty/);
  });
});
