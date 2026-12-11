# Can CI/CD keep the ecosystem coverage current?

**Date:** 2026-12-11  
**Question:** can the existing pipelines cover the additional ecosystem
packages consistently, watch the official SolidJS list for new projects, and
notice when a project gains Solid 2 support, without a manual pass every time?

**Short answer:** yes for the list and for package onboarding, with one
important correction: the official page does not publish compatibility status.
Support is still derived from npm declarations, the scanner and smoke runs. The
page can be watched automatically; it cannot answer "is this Solid 2 ready?".

## What the official page gives us

The [Solid ecosystem page](https://www.solidjs.com/ecosystem/) is a single
server-rendered Astro document, about 369 KB, with no JSON endpoint. A Playwright
network capture recorded only the document and Cloudflare RUM/challenge
requests, so there is nothing to poll except the HTML or the upstream source.

The HTML is regular enough to parse without a browser:

```text
<section>
  <h2>Primitives</h2>
  <ul>
    <li>
      <h3><a href="https://github.com/thisbeyond/solid-dnd">solid-dnd</a></h3>
      <p class="description">…</p>
      <p class="meta">By …</p>
    </li>
    …
  </ul>
</section>
```

The page repeats a project in every category it belongs to: the 2026-12-11
snapshot has **236 cards for 156 unique project URLs**. A structural parse that
merges by URL and collects categories in page order reproduced all 156 catalog
URLs and every `pageCategories` value with **0 mismatches** against
`registry/catalog.yml`. No headless browser is needed; `jsdom` is already a
repository dependency.

The source repository, [`solidjs/solid-site`](https://github.com/solidjs/solid-site),
does contain [`src/ecosystem/utilities.ts`](https://github.com/solidjs/solid-site/blob/main/src/ecosystem/utilities.ts)
(about 105 KB, 228 entries: 190 packages and 38 libraries). Of those, 72 are
marked `maintained: false`, and the page's default **Hide unmaintained** filter
leaves exactly 156 visible (127 packages and 29 libraries). The rendered page is
the published contract readers actually see, so the sync watches the page and
treats the source file as an early-warning signal at most.

## What the page does not tell us

Cards carry a title, description, author, categories and optional badges such as
**Official** and **New**. They do not carry a Solid 1/Solid 2 verdict. The
upstream data model has a `solid2` hint, set on one entry (Solid Devtools), but
the rendered page exposes no such badge or filter, so it is not a status source.
The site's Solid 2 material directs readers to each project's README. That
means:

- A new page entry can be discovered automatically.
- Whether that entry supports Solid 2 cannot be read from the page. It still
  comes from the package's declared range, the tarball scan and the smoke
  matrix, exactly as for the current 14 packages.
- "When it gains Solid 2 support" is already answered by the daily collect and
  the status engine once the package is tracked. The missing piece was adding
  the package, not detecting the change.

## Can the pipelines absorb the larger set?

The existing pipelines are structurally suitable: collect → scan → engine →
dataset, with smoke as a separate matrix. The constraints are capacity, not
architecture.

| Constraint | Today | At 125 packages | Consequence |
|---|---|---|---|
| Collect | 14 packages, 30-minute timeout | Unmeasured | Measure at 50 and 125; add `--shard` only above 20 minutes |
| API | 16.4 KiB gzip / 14 records | About 136 KiB projected | Re-base the 150 KiB total at 100 tracked; 25 KiB per endpoint unchanged |
| Smoke | 3 cells a night, 256-cell ceiling | 42 nights per pass | Raise the default to 20 and order never-tested first |
| Actions matrix | — | 256 jobs per workflow run | Existing planner ceiling is already the platform limit |
| Actions schedule | Hourly sentinel | Weekly sync | Public repositories disable scheduled workflows after 60 days of inactivity |

These are the same gates already recorded in
[the coverage plan](../plans/2026-12-ecosystem-coverage.md), so the sync does not
add a new scaling assumption. It does add one more scheduled workflow, which
must be covered by the existing watchdog/runbook discipline because GitHub
[disables scheduled workflows after 60 days without repository activity](https://docs.github.com/en/actions/reference/events-that-trigger-workflows#schedule)
in a public repository.

GitHub's documented limits also matter at the top end: a matrix can generate
[at most 256 jobs per workflow run](https://docs.github.com/en/actions/reference/limits),
and a workflow's `GITHUB_TOKEN` can create pull requests only when
**Allow GitHub Actions to create and approve pull requests** is enabled. That
setting is off here, which is why the sync publishes a branch and an issue
instead of a PR.

## Design chosen

1. **Weekly, plus manual dispatch.** A scheduled `Catalog sync` workflow fetches
   the page, parses it structurally, and diffs it against
   `registry/catalog.yml`.
2. **Fail closed.** Fewer than 100 parsed projects, or removal of more than 20%
   of the catalog, fails the job instead of writing a truncated catalog. A
   markup change is visible as a red run, not as silent data loss.
3. **Resolve only what is new.** New projects are matched to npm by exact
   package name or by an exact repository match from npm search. A package is a
   `candidate` only when it declares `solid-js`; a package with no declaration
   is `out-of-scope`; no match stays `catalog-only` with a reason. Existing
   human decisions are never overwritten.
4. **Propose, do not promote.** The workflow writes the updated catalog and any
   new registry files to `automation/catalog-sync`, then opens or updates one
   issue with the report and a compare link. A resolved new package is proposed
   with a registry file and a `tracked` row, because a `candidate` row plus a
   registry file would fail reconciliation; merging the reviewed PR is still the
   only promotion. This preserves the rule in [the methodology](../METHODOLOGY.md)
   that candidates are promoted only by review.
5. **No auto-merge and no approval.** The workflow has `contents: write` and
   `issues: write` only. It does not need the disabled PR-creation setting. If a
   `FIXTURE_REFRESH_TOKEN` or the setting is enabled later, opening a PR can be
   added without changing the parser or the diff.

The resolver deliberately trusts exact names and repository matches only. npm
search is useful for finding a scoped adapter such as `@thisbeyond/solid-dnd`,
but searching by title and taking the first hit would mis-map similar names.
Search is retried once on `429`, runs sequentially for new entries only, and its
failure is reported as an unresolved project rather than a guess.

## What this does not automate

The 111 candidates already in the catalog are still onboarded through the
phased plan: at most 20 registry files per PR, a pilot at 34 packages, and
measurements before the rest. Bulk-generating 111 registry files would bypass
those gates and produce unreviewed category and family guesses. The sync keeps
the list current and handles new page projects; it does not replace the
rollout. For an existing candidate, Solid 2 support is not tracked until the
rollout adds it. For a new page project, the sync adds it immediately, so the
next collect and engine run produce the status.

## Evidence from the implementation

- `parseEcosystemHtml` returns **156 projects / 236 cards** from the live page.
- Categories and URLs match the catalog with **0 mismatches**.
- A live `pnpm catalog:sync` run reports **no change across 156 page projects**.
- 22 focused tests cover duplicate cards, category changes, removals, merge
  preservation, the plausibility guards, version bumps, npm resolution,
  repository matching, registry proposals, duplicate-package avoidance (against
  the catalog and within one run), and reconciliation of a proposed entry.
- `pnpm typecheck` and `pnpm catalog:check` stay green.

## Risks and limits

- **Markup drift.** A structural change can break the parser; the count guard
  turns that into a failed run. The description selector also depends on a
  class containing `description`, but a missing description only makes the
  generated note generic.
- **Large legitimate removals.** A real page reorganisation could remove more
  than 20%; `--allow-large-change` is the deliberate override, after checking
  the page.
- **Ambiguous npm mappings.** These stay `catalog-only` and appear in the issue
  report for a human. That is intentional: a wrong package mapping is worse than
  an unresolved row.
- **Issue/branch churn.** The branch is force-updated and one issue is reused
  and commented on, so a weekly no-change run produces no notification. A run
  that finds a change after a previous proposal updates the same issue.
- **CI egress.** The page is served through Cloudflare. If a GitHub Actions
  runner receives a challenge or 403, the run fails visibly. The upstream
  `utilities.ts` is not a drop-in fallback: it has 228 entries including 72 the
  page hides as unmaintained, and safely parsing it would need a TypeScript
  parser rather than executing fetched code. The manual fallback is a saved page
  plus `--html`.
- **No status from the page.** The sync cannot shorten the evidence pipeline;
  the existing collect/scan/smoke path remains the only source of a status.

## Sources

- [Official ecosystem page](https://www.solidjs.com/ecosystem/)
- [`solidjs/solid-site` ecosystem data](https://github.com/solidjs/solid-site/blob/main/src/ecosystem/utilities.ts)
- [GitHub Actions limits](https://docs.github.com/en/actions/reference/limits)
- [Scheduled workflow behaviour](https://docs.github.com/en/actions/reference/events-that-trigger-workflows#schedule)
- [Repository Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)
- [The coverage plan](../plans/2026-12-ecosystem-coverage.md) and
  [ADR 0008](../adr/0008-catalog-sync.md)
