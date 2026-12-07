#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { JSDOM } from "jsdom";

/**
 * Enforce the landing page's script and stylesheet budget.
 *
 * The budget in the style guide (§12.1) is about what a visitor downloads, so
 * this reads the built `index.html` and measures the files it actually
 * references — the page's own module and its preloaded chunks, plus the shared
 * stylesheet — rather than every artefact under `_astro`. Sizes are gzip,
 * because that is what GitHub Pages serves; raw bytes are printed for context.
 *
 * The JSON API is measured the same way: every endpoint under `api/v1` has a
 * per-file ceiling so one record cannot quietly grow into a multi-megabyte
 * response, and the whole tree has a total ceiling so the dataset cannot bloat
 * without a visible decision.
 */
const DIST = path.resolve("site/dist");
const LANDING = path.join(DIST, "index.html");
const API = path.join(DIST, "api", "v1");
const base = (process.env.SITE_BASE ?? "/").replace(/\/$/, "");

const BUDGETS = {
  script: 150 * 1024,
  style: 50 * 1024,
} as const;

const API_BUDGETS = {
  file: 25 * 1024,
  total: 150 * 1024,
} as const;

type Asset = { file: string; kind: keyof typeof BUDGETS; raw: number; gzip: number };
type Payload = { file: string; raw: number; gzip: number };

async function jsonFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await jsonFiles(target)));
    else if (entry.isFile() && entry.name.endsWith(".json")) files.push(target);
  }
  return files;
}

function resolveAsset(href: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(href, "https://joeyhammoth.github.io").pathname;
  } catch {
    return null;
  }
  if (base) {
    if (pathname !== base && !pathname.startsWith(`${base}/`)) return null;
    pathname = pathname.slice(base.length) || "/";
  }
  const relative = pathname.replace(/^\/+/, "");
  const file = path.resolve(DIST, relative);
  if (file !== DIST && !file.startsWith(`${DIST}${path.sep}`)) return null;
  return file;
}

function kib(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

async function main(): Promise<void> {
  let html: string;
  try {
    html = await readFile(LANDING, "utf8");
  } catch {
    console.error(`${LANDING} is missing; run \`pnpm run site:build\` first.`);
    process.exitCode = 1;
    return;
  }

  const dom = new JSDOM(html);
  const document = dom.window.document;
  const references: { href: string; kind: keyof typeof BUDGETS }[] = [];

  for (const script of document.querySelectorAll("script[src]")) {
    const href = script.getAttribute("src");
    if (href) references.push({ href, kind: "script" });
  }
  for (const preload of document.querySelectorAll('link[rel="modulepreload"][href]')) {
    const href = preload.getAttribute("href");
    if (href) references.push({ href, kind: "script" });
  }
  for (const stylesheet of document.querySelectorAll('link[rel="stylesheet"][href]')) {
    const href = stylesheet.getAttribute("href");
    if (href) references.push({ href, kind: "style" });
  }

  const seen = new Set<string>();
  const assets: Asset[] = [];
  const missing: string[] = [];

  for (const reference of references) {
    const file = resolveAsset(reference.href);
    if (!file) continue;
    if (seen.has(file)) continue;
    seen.add(file);
    let contents: Buffer;
    try {
      contents = await readFile(file);
    } catch {
      missing.push(reference.href);
      continue;
    }
    assets.push({
      file: path.relative(DIST, file).replaceAll(path.sep, "/"),
      kind: reference.kind,
      raw: contents.byteLength,
      gzip: gzipSync(contents, { level: 9 }).byteLength,
    });
  }
  dom.window.close();

  if (missing.length > 0) {
    for (const href of missing) console.error(`missing asset: ${href}`);
    console.error(`\n${missing.length} referenced asset(s) are not in ${DIST}.`);
    process.exitCode = 1;
    return;
  }
  if (assets.length === 0) {
    console.error("No landing scripts or stylesheets found in index.html.");
    process.exitCode = 1;
    return;
  }

  const totals = { script: 0, style: 0 };
  for (const asset of assets) {
    totals[asset.kind] += asset.gzip;
    console.log(
      `  ${asset.kind.padEnd(6)} ${asset.file.padEnd(58)} ` +
        `${kib(asset.gzip).padStart(9)} gzip (${kib(asset.raw)} raw)`,
    );
  }

  const failures: string[] = [];
  for (const kind of Object.keys(BUDGETS) as (keyof typeof BUDGETS)[]) {
    const budget = BUDGETS[kind];
    const label = kind === "script" ? "JS" : "CSS";
    console.log(`size: landing ${label} ${kib(totals[kind])} / ${kib(budget)} budget`);
    if (totals[kind] > budget) failures.push(`${label} ${kib(totals[kind])} exceeds ${kib(budget)}`);
  }

  let apiFiles: string[];
  try {
    apiFiles = await jsonFiles(API);
  } catch {
    console.error(`${API} is missing; run \`pnpm run site:build\` first.`);
    process.exitCode = 1;
    return;
  }
  if (apiFiles.length === 0) {
    console.error(`No JSON endpoints found under ${API}.`);
    process.exitCode = 1;
    return;
  }

  const payloads: Payload[] = [];
  for (const file of apiFiles) {
    const contents = await readFile(file);
    payloads.push({
      file: path.relative(DIST, file).replaceAll(path.sep, "/"),
      raw: contents.byteLength,
      gzip: gzipSync(contents, { level: 9 }).byteLength,
    });
  }
  payloads.sort((a, b) => b.gzip - a.gzip);

  const apiTotal = payloads.reduce((sum, payload) => sum + payload.gzip, 0);
  for (const payload of payloads.slice(0, 5)) {
    console.log(`  api    ${payload.file.padEnd(58)} ${kib(payload.gzip).padStart(9)} gzip`);
  }
  if (payloads.length > 5) {
    console.log(`  api    … ${payloads.length - 5} more endpoint(s)`);
  }
  console.log(
    `size: API ${payloads.length} endpoint(s), ${kib(apiTotal)} gzip total ` +
      `(largest ${kib(payloads[0]?.gzip ?? 0)})`,
  );
  for (const payload of payloads) {
    if (payload.gzip > API_BUDGETS.file) {
      failures.push(`${payload.file} ${kib(payload.gzip)} exceeds the ${kib(API_BUDGETS.file)} endpoint budget`);
    }
  }
  if (apiTotal > API_BUDGETS.total) {
    failures.push(`API total ${kib(apiTotal)} exceeds ${kib(API_BUDGETS.total)}`);
  }

  if (failures.length > 0) {
    for (const failure of failures) console.error(failure);
    process.exitCode = 1;
  }
}

await main();
