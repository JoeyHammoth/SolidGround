# Catalog sync runbook

The weekly `Catalog sync` workflow compares
[the official Solid ecosystem page](https://www.solidjs.com/ecosystem/) with
`registry/catalog.yml`. It never merges or promotes a package. When the page
changes it pushes a proposal to `automation/catalog-sync` and opens or updates
one issue.

## Normal run

1. The workflow fetches the page, parses **at least 100** projects, and diffs by
   URL.
2. If nothing changed, the run is green and posts no issue.
3. If something changed, it writes the updated catalog and any new registry
   files, commits them to `automation/catalog-sync`, uploads
   `catalog-sync-report`, and comments on the open
   `Catalog sync: official ecosystem page changed` issue (or opens it).
4. A reviewer reads the report and the compare link, opens the PR, lets CI run,
   and merges. The branch push uses `GITHUB_TOKEN`, so CI starts when the PR is
   opened, not when the branch is pushed.

## Local reproduction

```bash
# Check against a saved page; no network and no write
pnpm catalog:sync -- --html /tmp/ecosystem.html

# Use the live page and write the proposal locally
pnpm catalog:sync -- --write --write-registry

# Validate the result before opening a PR
pnpm catalog:check
pnpm typecheck
pnpm vitest run scripts/test/catalog-sync.test.ts
```

Useful flags:

| Flag | Effect |
|---|---|
| `--html <path>` | Parse a saved page instead of fetching |
| `--no-resolve` | Skip npm resolution; new projects stay `catalog-only` |
| `--write` | Write `registry/catalog.yml` |
| `--write-registry` | Write proposed `registry/packages/*.yml` files |
| `--report <path>` | Write the Markdown report |
| `--allow-large-change` | Permit removal of more than 20% of the catalog |

## Review checklist

- New `candidate` rows have a package that really declares `solid-js`.
- Generated categories and families are a starting point; correct them if the
  heuristic is wrong.
- `out-of-scope` and `catalog-only` rows have a reason a reader can understand.
- A row with `link` sends readers to a working destination while `url` stays
the page's sync key; drop `link` if the page fixes the URL.
- A removed row is genuinely gone from the page, not a parse regression.
- Generated registry files do not overwrite an existing package or file.
- No new row maps to an npm package that is already catalogued under another
  URL; the sync would leave that row `catalog-only` with the existing URL.
- The catalog counts and `pnpm catalog:check` agree.
- Nothing is marked `tracked` until its registry file is in the same PR.

## Failure modes

| Symptom | Likely cause | Action |
|---|---|---|
| `parsed N projects, expected at least 100` | Page markup changed or the fetch returned an error page | Inspect the HTML; update the parser and its fixture; do not lower the guard |
| Fetch returns 403 or a challenge | Cloudflare refused the client, not the network | The script already retries with browser headers and then with `curl`. If all three fail, save the page and use `--html`; do not silently switch to the upstream `utilities.ts`, which has 228 entries including 72 hidden as unmaintained |
| `would remove N of 156 projects` | Real page reorganisation or a broken parse | Check the page; rerun with `--allow-large-change` only if the removals are real |
| `npm search failed` in the report | npm search rate limit or outage | Exact-name matches still resolve; check the unresolved rows manually |
| Workflow cannot push | `contents: write` missing or branch protection | Restore the job permission; the branch is bot-owned |
| Workflow cannot open the issue | `issues: write` missing or issues disabled | Restore the permission; the report artifact is still uploaded |
| Issue is stale after a green run | The page matches the catalog but the old proposal was not merged | Close the issue and delete the automation branch, or merge the proposal |

## Why the fetch falls back to curl

The first real run of this workflow failed with `403` even though the page was
reachable. A probe from the same runner showed the split plainly: `curl` was
served the page (200) with the sync's own user agent, at the same moment that
Node's `fetch` was refused (403) for every header set tried — plain, browser
user agent, and browser headers including `accept-language` and
`upgrade-insecure-requests`. That is a TLS-fingerprint block, so no header
change can fix it; the request has to come from a different client.

`fetchHtml` therefore tries `fetch` with the bot user agent, retries once with
browser headers, then runs `curl` with the same browser headers. Any other
status is not retried. A run where all three are refused still fails: a blocked
page must never be read as "no change".

If the fallback stops working, check it before touching the parser:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' -A 'Mozilla/5.0' https://www.solidjs.com/ecosystem/
```

## Turning on PR creation later

If the repository enables **Allow GitHub Actions to create and approve pull
requests**, or a token with PR permission is added, the workflow can open a PR
instead of an issue. Keep the same parser, diff and review rules: this changes
the delivery surface, not the promotion policy.

## Related

- [Coverage plan](../plans/2026-12-ecosystem-coverage.md)
- [ADR 0008](../adr/0008-catalog-sync.md)
- [Research note](../research/2026-12-ecosystem-automation.md)
