# Collection runbook

`collect.yml` turns live npm evidence into the dataset on the `data` branch.

## What runs

| Job | Token | What it does |
|---|---|---|
| `collect` | `contents: read` | Reads `registry/` and `rules/`, fetches npm packuments, reads each GitHub repository's archive flag, scans published tarballs (`--scan`), validates the result against the schemas, uploads it as an artifact. |
| `publish` | `contents: write` | Checks out `data`, replaces everything except `.sentinel/`, and commits the new dataset. |

Only `publish` can write, and only to `data`. `main` stays reviewable.

## Repository archive flag

The collector asks `GET https://api.github.com/repos/<owner>/<repo>` for the
`archived` flag of each package's repository. Names are derived from the
normalised npm `repository` URL and deduplicated, so a monorepo shared by a
family costs one request: 128 packages resolve to 111 repositories today. The
flag feeds `upstream.isArchived`, and the engine marks an archived repository
`unmaintained` even when its last release is recent.

A token is required (`GITHUB_TOKEN`, or `GH_TOKEN` locally). Unauthenticated
GitHub allows 60 requests an hour, so without one the collector skips the
lookup and leaves the signal false rather than reading a partial set. The flag
is fail-soft: a 404 from a renamed or deleted repository, a timeout or a rate
limit leaves the record as it was. A local `pnpm run dataset` without a token
prints that it skipped the archive signals.

## Repository audit and `known-missing.json`

The collector has to treat a failed repository lookup as unknown, so a renamed
or deleted repository never reaches a record. `repo-audit.yml` looks for that
rot separately: weekly, Mondays at 06:43 UTC (or by dispatch), it checks out
the published `data` branch, runs `pnpm audit:repos --data data` and puts the
Markdown report on the run page and in the `repo-status` artifact. It writes
nothing and needs only `contents: read` plus `issues: write`.

The report separates live, archived, missing (404) and unavailable
repositories, and calls out archived repositories whose package the edition
still marks `ready`. That last list should empty out on the next collect: the
archive flag becomes an `unmaintained` reason there, so a list that survives a
collect means the edition is behind the repository.

Every report is also compared with the generated allowlist the site reads,
`site/src/lib/known-missing.json`:

- **A repository stops resolving.** The run fails `--check-known` and the
  workflow opens or updates one issue, "Repository audit: tracked repositories
  no longer resolve", naming the URL. A 404 is not proof of abandonment: the
  repository may have been renamed, deleted or made private. Confirm it before
  changing anything; if npm still publishes a live repository, fix the
  registry entry instead.
- **A repository comes back.** The stored entry is stale, the run reports
  `resolves again` and fails the same check.
- **Recovery.** Never hand-edit the allowlist; regenerate it from a fresh
  `data` checkout, then commit the result:

  ```bash
  git fetch origin data
  rm -rf /tmp/sg-data && mkdir -p /tmp/sg-data
  git archive origin/data | tar -x -C /tmp/sg-data
  pnpm audit:repos --data /tmp/sg-data --write-known site/src/lib/known-missing.json
  ```

  Regeneration drops what resolves and adds the new 404s, so the next weekly
  run matches, goes green and closes the issue. Until then the site stops
  linking a repository the report calls missing (`repositoryLink`), which
  changes package pages and `/needs-help/`.
- **Issue lifecycle.** The workflow opens or updates the issue only when a
  newly missing repository makes `--check-known` fail, and closes it on the
  first run that matches the allowlist again, even while allowlisted missing
  repositories remain in the report. A stale entry that resolves again fails
  the check without opening a missing-repository issue.
- **Monitors.** `pnpm audit:repos --data data --json` prints the same audit as
  a document — counts, one entry per repository with its packages, and
  `archivedReady` — and, with `--known`, the drift. Exit codes are unchanged:
  `--check-known` still fails when the allowlist disagrees.

A failed lookup (`unavailable`) is not a 404 and never fails the check: the
run records the reason and leaves the allowlist alone.

## When

- The sentinel (`sentinel.yml`) dispatches it when a Solid dist-tag, release or
  migration-docs hash changes.
- Daily at 03:17 UTC.
- Manually: `gh workflow run collect.yml`.

## What a run costs

The registry's 128 packages today, plus 111 GitHub repository requests, no
download-statistics endpoint when `--no-downloads` is used, and one tarball per
package for the scan. A normal run is a minute, not a few minutes: [M8](../plans/2026-12-ecosystem-coverage.md) closed
at 128 packages and the run does not need the 30-minute timeout raised or a
shard added ([ADR 0009](../adr/0009-pipeline-scale-at-124.md)).

Measured locally with `--scan` on 2026-12-12 and 2026-12-13, warm pnpm store,
200 Mbit/s link:

| Registry | Records | Wall clock |
|---|---|---|
| 34 packages | 34 | 19.7s |
| 50 packages | 50 | 23.5s |
| 124 packages | 124 | 49.3s |
| 128 packages | 128 | 52.3s |

About 2.5 records a second, and the cost per package falls as the run gets
longer (the first record pays the cold-cache cost). At this rate the 30-minute
timeout would not bind until roughly 4,500 packages, so Collect only needs
sharding if npm starts rate-limiting rather than for wall clock.

## When it looks broken

- **`collect` fails on one package.** The collector throws on a failed packument
  fetch rather than silently dropping a record. Re-run; npm registry errors are
  usually transient. A failed GitHub archive request is not fatal: it leaves the
  flag false and the run continues.
- **`--scan` fails for a package.** The scanner logs `scan skipped` and leaves
  `clean: null`, which downgrades that package to declared evidence. It never
  invents a finding.
- **`publish` reports nothing to commit.** The dataset was identical; that is a
  success, not a failure.
- **No events appear.** Events are a diff against the previous edition, so a
  first run, or a rerun that changed nothing, adds none by design. Set
  `events.ndjson` aside to watch the next run bootstrap from scratch.
- **The site still shows old data.** A successful publish dispatches
  `deploy.yml`, which rebuilds the site from a fresh checkout of `data`. If the
  site lags behind, check that the dispatch ran; a push made with `GITHUB_TOKEN`
  does not trigger workflows on its own.
