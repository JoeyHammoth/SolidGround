#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { JSDOM } from "jsdom";

/**
 * Check every outbound http(s) link in the built site.
 *
 * `scripts/links.ts` owns the files and fragments the build controls. This
 * script owns the other half: the GitHub, npm and documentation URLs the site
 * sends readers to. It is meant to run on a schedule, not on a pull request,
 * because a third party's outage should not fail an unrelated change.
 *
 * Requests are HEAD first, then GET when a host rejects HEAD. A 403 or 429 is
 * reported as unverified rather than broken: the large hosts in the registry
 * (npm's website in particular) block non-browser clients even when the page
 * exists, and a false alarm is worse than a missing check. Everything else
 * that does not answer 2xx/3xx, including timeouts and DNS failures, fails the
 * run.
 *
 * Without arguments a broken link exits non-zero, which is what a maintainer
 * running it by hand wants. The scheduled workflow adds `--issue`: the run then
 * records the failure on one tracking issue (creating it, or updating it when
 * the failing set changes) and closes that issue on the first clean run. The
 * issue is the durable record, so a state it already carries does not turn the
 * nightly red again.
 */
const DIST = path.resolve("site/dist");
const ISSUE_TITLE = "links: the outbound link check is failing";
const SITE_ORIGIN = "https://joeyhammoth.github.io";
const USER_AGENT =
  "Mozilla/5.0 (compatible; SolidGround link checker; +https://github.com/JoeyHammoth/SolidGround)";
const TIMEOUT_MS = 15_000;
const CONCURRENCY = 1;
// GitHub answers 429 once more than about one request per second arrives from
// an unauthenticated client, which is its documented guidance. One worker at a
// one-second interval keeps the whole run under the limit.

type Link = { url: string; sources: Set<string> };
type Result = { link: Link; outcome: "ok" | "blocked" | "broken"; detail: string };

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

function pagePath(file: string): string {
  const relative = path.relative(DIST, file).replaceAll(path.sep, "/");
  return `/${relative === "index.html" ? "" : relative.replace(/\/index\.html$/, "/")}`;
}

async function collect(): Promise<Map<string, Link>> {
  const files = await htmlFiles(DIST);
  const links = new Map<string, Link>();
  for (const file of files) {
    const dom = new JSDOM(await readFile(file, "utf8"));
    for (const anchor of dom.window.document.querySelectorAll("a[href]")) {
      const href = (anchor.getAttribute("href") ?? "").trim();
      if (!/^https?:/i.test(href)) continue;
      let url: URL;
      try {
        url = new URL(href);
      } catch {
        continue;
      }
      if (`${url.protocol}//${url.host}` === SITE_ORIGIN) continue;
      url.hash = "";
      const key = url.href;
      const existing = links.get(key);
      if (existing) existing.sources.add(pagePath(file));
      else links.set(key, { url: key, sources: new Set([pagePath(file)]) });
    }
    dom.window.close();
  }
  return links;
}

async function fetchStatus(
  url: string,
  method: "HEAD" | "GET",
  redirect: RequestRedirect = "follow",
): Promise<number> {
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  const response = await fetch(url, {
    method,
    redirect,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "user-agent": USER_AGENT, accept: "text/html,*/*" },
  });
  return response.status;
}

/**
 * npm's website blocks non-browser clients, but the registry behind it answers
 * a plain request. The package page URL carries the package name, so the
 * registry can still tell us whether the package exists at all.
 */
async function npmPackage(url: string): Promise<string | null> {
  // Scoped names contain a slash (`@solidjs/router`), so capture both segments.
  const match = /^https:\/\/www\.npmjs\.com\/package\/((?:@[^/?#]+\/)?[^/?#]+)\/?$/.exec(url);
  if (!match?.[1]) return null;
  const name = decodeURIComponent(match[1]);
  try {
    const response = await fetch(`https://registry.npmjs.org/${name}`, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": USER_AGENT },
    });
    return response.status >= 200 && response.status < 400
      ? `npm page blocks bots; registry confirms ${name}`
      : `registry has no package named ${name} (${response.status})`;
  } catch {
    return null;
  }
}

async function check(link: Link): Promise<Result> {
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      let status = await fetchStatus(link.url, "HEAD");
      // Some servers refuse HEAD but serve the page to GET.
      if (status === 403 || status === 405 || status === 501) {
        status = await fetchStatus(link.url, "GET");
      }
      if (status >= 200 && status < 400) return { link, outcome: "ok", detail: String(status) };
      if (status === 429) {
        // GitHub answers 429 for the login page that its issue links redirect
        // to, while the source itself still answers 302. The redirect proves
        // the path exists, so the destination being throttled is not a break.
        const source = await fetchStatus(link.url, "HEAD", "manual");
        if (source >= 300 && source < 400) {
          return { link, outcome: "ok", detail: `${source} from the source, ${status} on its target` };
        }
      }
      if (status === 403 || status === 429) {
        const fallback = await npmPackage(link.url);
        if (fallback?.startsWith("npm page")) return { link, outcome: "ok", detail: fallback };
        if (fallback) return { link, outcome: "broken", detail: fallback };
        return { link, outcome: "blocked", detail: `${status} (bot protection?)` };
      }
      return { link, outcome: "broken", detail: String(status) };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      // A timeout or reset can be transient; the second attempt decides.
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  return { link, outcome: "broken", detail: lastError };
}

type IssueOutcome = "created" | "commented" | "unchanged" | "closed" | "none";

function signature(broken: readonly Result[]): string {
  return createHash("sha256")
    .update(broken.map((result) => `${result.link.url} ${result.detail}`).sort().join("\n"))
    .digest("hex");
}

function issueBody(broken: readonly Result[], checked: number, blocked: number): string {
  const rows = broken.map((result) => {
    const sources = [...result.link.sources].map((source) => `\`${source}\``).join(", ");
    return `| \`${result.link.url}\` | ${result.detail} | ${sources} |`;
  });
  return [
    "<!-- solid-ground:external-links -->",
    `<!-- signature:${signature(broken)} -->`,
    "",
    "The scheduled outbound link check could not reach these URLs.",
    "",
    "| URL | Result | Linked from |",
    "| --- | --- | --- |",
    ...rows,
    "",
    `Checked ${checked} link(s); ${blocked} were blocked by bot protection and not verified.`,
    "",
    "Fix the link, or remove it if the target is gone. This issue closes on the next run that finds every outbound link reachable.",
  ].join("\n");
}

function gh(args: string[]): string {
  return execFileSync("gh", args, { encoding: "utf8", env: process.env });
}

function findIssue(): { number: number; body: string } | null {
  const raw = gh([
    "issue",
    "list",
    "--state",
    "open",
    "--limit",
    "100",
    "--json",
    "number,title,body",
  ]);
  const issues = JSON.parse(raw) as { number: number; title: string; body: string }[];
  const match = issues.find((issue) => issue.title === ISSUE_TITLE);
  return match ? { number: match.number, body: match.body } : null;
}

/** Create, update or close the tracking issue; return what changed. */
function syncIssue(
  broken: readonly Result[],
  checked: number,
  blocked: number,
): IssueOutcome {
  const existing = findIssue();
  if (broken.length === 0) {
    if (!existing) return "none";
    gh([
      "issue",
      "close",
      String(existing.number),
      "--comment",
      "Every outbound link resolves again. Closing.",
    ]);
    return "closed";
  }

  const body = issueBody(broken, checked, blocked);
  if (!existing) {
    gh(["issue", "create", "--title", ISSUE_TITLE, "--body", body, "--label", "ci"]);
    return "created";
  }
  if (existing.body.includes(`<!-- signature:${signature(broken)} -->`)) return "unchanged";
  gh(["issue", "edit", String(existing.number), "--body", body]);
  gh([
    "issue",
    "comment",
    String(existing.number),
    "--body",
    "The failing set changed; the table above is current.",
  ]);
  return "commented";
}

function writeOutcome(outcome: IssueOutcome): void {
  console.log(`links: issue ${outcome}`);
  const output = process.env["GITHUB_OUTPUT"];
  if (output) appendFileSync(output, `outcome=${outcome}\n`);
}

async function main(): Promise<void> {
  const issueMode = process.argv.includes("--issue");
  let links: Map<string, Link>;
  try {
    links = await collect();
  } catch {
    console.error(`${DIST} is missing; run \`pnpm run site:build\` first.`);
    process.exitCode = 1;
    return;
  }

  const queue = [...links.values()];
  const results: Result[] = [];
  let next = 0;
  console.log(`links: checking ${queue.length} outbound link(s)`);
  const worker = async (): Promise<void> => {
    while (next < queue.length) {
      const link = queue[next];
      next += 1;
      if (!link) return;
      results.push(await check(link));
      if (results.length % 10 === 0 || results.length === queue.length) {
        const broken = results.filter((result) => result.outcome === "broken").length;
        const blocked = results.filter((result) => result.outcome === "blocked").length;
        console.log(
          `links: ${results.length}/${queue.length} checked (${broken} broken, ${blocked} blocked)`,
        );
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));

  const broken = results.filter((result) => result.outcome === "broken");
  const blocked = results.filter((result) => result.outcome === "blocked");

  for (const result of broken) {
    const sources = [...result.link.sources].join(", ");
    console.error(`${result.link.url} → ${result.detail} (linked from ${sources})`);
  }
  for (const result of blocked) {
    console.warn(`${result.link.url} → ${result.detail}; not verified`);
  }

  if (broken.length > 0) {
    console.error(
      `\n${broken.length} broken outbound link(s) of ${results.length} checked.`,
    );
    if (issueMode) {
      try {
        writeOutcome(syncIssue(broken, results.length, blocked.length));
      } catch (error) {
        console.error(`could not sync the tracking issue: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      }
      return;
    }
    process.exitCode = 1;
    return;
  }
  console.log(
    `links: ${results.length - blocked.length} outbound link(s) resolve` +
      `${blocked.length > 0 ? `, ${blocked.length} blocked by bot protection` : ""}.`,
  );
  if (issueMode) {
    try {
      writeOutcome(syncIssue([], results.length, blocked.length));
    } catch (error) {
      console.error(`could not close the tracking issue: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    }
  }
}

await main();
