#!/usr/bin/env node
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { JSDOM } from "jsdom";

/**
 * Check every internal link and fragment in the built site.
 *
 * The site is deployed from a project base (`/SolidGround`), so the same
 * document has to work at `/` locally and under a prefix in production. The
 * checker strips `SITE_BASE` from root-relative URLs before mapping them onto
 * `site/dist`, and fails when a target file or an in-page `id` is missing.
 *
 * External URLs are not fetched: a nightly link checker owns the internet.
 * This gate is about the links the build itself controls.
 */
const DIST = path.resolve("site/dist");
const base = (process.env.SITE_BASE ?? "/").replace(/\/$/, "");
const ORIGIN = "https://joeyhammoth.github.io";

type Page = { file: string; url: string; document: JSDOM["window"]["document"] };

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

function pageUrl(file: string): string {
  const relative = path.relative(DIST, file).replaceAll(path.sep, "/");
  const withoutIndex = relative === "index.html" ? "" : relative.replace(/\/index\.html$/, "/");
  return `${base}/${withoutIndex}`;
}

function stripOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (`${url.protocol}//${url.host}` !== ORIGIN) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

/** Map a URL path onto a built file, or null when nothing can satisfy it. */
async function resolve(pathname: string): Promise<string | null> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.startsWith("/")) {
    if (base) {
      if (decoded !== base && !decoded.startsWith(`${base}/`)) return null;
      decoded = decoded.slice(base.length) || "/";
    }
  } else {
    return null;
  }
  const relative = decoded.replace(/^\/+/, "");
  const target = path.resolve(DIST, relative);
  if (target !== DIST && !target.startsWith(`${DIST}${path.sep}`)) return null;

  const candidates = decoded.endsWith("/")
    ? [path.join(target, "index.html")]
    : [target, `${target}.html`, path.join(target, "index.html")];
  for (const candidate of candidates) {
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      // Try the next shape.
    }
  }
  return null;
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

  const pages = new Map<string, Page>();
  for (const file of files) {
    const dom = new JSDOM(await readFile(file, "utf8"));
    pages.set(file, { file, url: pageUrl(file), document: dom.window.document });
  }

  const anchorsById = (page: Page): Set<string> => {
    const ids = new Set<string>();
    for (const element of page.document.querySelectorAll("[id]")) ids.add(element.id);
    for (const element of page.document.querySelectorAll("a[name]")) ids.add(element.getAttribute("name") ?? "");
    return ids;
  };

  const broken: string[] = [];
  let checked = 0;

  for (const page of pages.values()) {
    const links = new Set<string>();
    for (const element of page.document.querySelectorAll("a[href], link[href], script[src], img[src], source[src]")) {
      const value = element.getAttribute("href") ?? element.getAttribute("src");
      if (value) links.add(value.trim());
    }
    for (const img of page.document.querySelectorAll("img[srcset], source[srcset]")) {
      for (const entry of (img.getAttribute("srcset") ?? "").split(",")) {
        const value = entry.trim().split(/\s+/)[0];
        if (value) links.add(value);
      }
    }

    for (const href of links) {
      if (!href) continue;
      if (/^(mailto:|tel:|javascript:|data:)/i.test(href)) continue;

      let target = href;
      if (/^https?:/i.test(href)) {
        const sameSite = stripOrigin(href);
        if (!sameSite) continue;
        target = sameSite;
      }
      if (target.startsWith("#")) {
        checked += 1;
        const id = target.slice(1);
        if (id && !anchorsById(page).has(id)) broken.push(`${page.url} → ${href} (no element with id "${id}")`);
        continue;
      }

      const [beforeHash, hash = ""] = target.split("#", 2);
      const [pathname] = (beforeHash ?? "").split("?", 1);
      if (!pathname) continue;
      checked += 1;

      const file = await resolve(pathname);
      if (!file) {
        broken.push(`${page.url} → ${href} (no built file)`);
        continue;
      }
      if (!hash) continue;

      const destination = pages.get(file);
      if (!destination) continue;
      if (!anchorsById(destination).has(hash)) {
        broken.push(`${page.url} → ${href} (no element with id "${hash}")`);
      }
    }
  }

  if (broken.length > 0) {
    for (const line of broken) console.error(line);
    console.error(`\n${broken.length} broken internal link(s) across ${pages.size} page(s).`);
    process.exitCode = 1;
    return;
  }
  console.log(`links: ${checked} internal link(s) resolve across ${pages.size} page(s).`);
}

await main();
