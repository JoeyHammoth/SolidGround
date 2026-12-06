#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { JSDOM } from "jsdom";

/**
 * Run axe-core over the built pages, the way CI does. The site is static, so
 * the check reads the same HTML a reader gets; jsdom provides the DOM without a
 * browser download. axe is injected into each page's own window, because its
 * browser build reads `window` when it loads. Colour contrast needs real layout
 * and is disabled here — the rest of the WCAG A/AA rule set still runs.
 */
const require = createRequire(import.meta.url);
const axe = require("axe-core") as typeof import("axe-core");

const DIST = path.resolve("site/dist");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function htmlFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await htmlFiles(target)));
    else if (entry.isFile() && entry.name.endsWith(".html")) files.push(target);
  }
  return files;
}

async function main(): Promise<void> {
  let files: string[];
  try {
    files = await htmlFiles(DIST);
  } catch {
    console.error(`${DIST} is missing; run \`pnpm run site:build\` first.`);
    process.exitCode = 1;
    return;
  }

  let violations = 0;
  for (const file of files) {
    const page = `/${path.relative(DIST, file).replace(/\\/g, "/")}`;
    const dom = new JSDOM(await readFile(file, "utf8"), {
      url: `https://joeyhammoth.github.io/SolidGround${page}`,
      pretendToBeVisual: true,
      runScripts: "outside-only",
    });
    try {
      dom.window.eval(axe.source);
      const runner = (dom.window as unknown as { axe: typeof axe }).axe;
      const result = await runner.run(dom.window.document, {
        runOnly: { type: "tag", values: TAGS },
        rules: { "color-contrast": { enabled: false } },
      });
      for (const violation of result.violations) {
        violations += violation.nodes.length;
        const targets = violation.nodes.map((node) => node.target.join(" ")).join("; ");
        console.error(
          `${page} [${violation.impact ?? "unknown"}] ${violation.id}: ${violation.help} — ${targets}`,
        );
      }
    } finally {
      dom.window.close();
    }
  }

  if (violations > 0) {
    console.error(`\n${violations} accessibility violation(s) across ${files.length} page(s).`);
    process.exitCode = 1;
    return;
  }
  console.log(`axe: ${files.length} page(s) clean for ${TAGS.join(", ")} (colour contrast excluded).`);
}

await main();
