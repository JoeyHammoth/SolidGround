import { chmod, copyFile } from "node:fs/promises";
import { build } from "esbuild";

// The CLI imports two private workspace packages. Bundling is what lets the
// tarball run on its own: `dependencies` stays empty, so publishing never
// installs a `workspace:*` specifier or reaches for an unpublished package.
await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  legalComments: "eof",
  // `yaml` is CommonJS and reaches for Node built-ins through `require`.
  // Without this, the ESM bundle only works while a workspace `require`
  // happens to be in scope; the installed tarball dies on `process`.
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);',
  },
  logLevel: "warning",
});

await chmod("dist/index.js", 0o755);

// The installed CLI has no repository around it. Ship the current index so
// `check` works offline; `--data` still points at a fresher edition.
await copyFile("../../fixtures/dataset/index.json", "dist/index.json");
