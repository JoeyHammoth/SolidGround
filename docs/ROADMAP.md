# Roadmap

Milestones mirror the design document. The project board is the live view; this
file is the stable summary. The status column reflects what is on `main`, not
what is planned.

| Milestone | Scope | Exit criteria | Status |
|---|---|---|---|
| **M0 Foundations** | Governance, licences, CI, security settings, spikes | CI green, security features on, ADRs recorded | ✅ done |
| **M1 Collector + engine** | Registry schema, npm collector, provenance, pure engine, dataset | 14 curated packages with `D`/`S` verdicts, engine tests green | ✅ v0.1 |
| **M2 Site MVP** | Astro dashboard, package pages, methodology, API JSON, Pages deploy | Live site, working links, data-age banner, accessible | ✅ live; axe in CI (contrast excluded) |
| **M3 Static scan + badges + sentinel** | Export-surface builder, tarball scanner, Shields endpoints, hourly sentinel | Scanner meets the hand-verified ground truth; sentinel triggers rerun | ✅ 320/320 on the pinned corpus; rules drift live |
| **M4 Smoke verification + canary** | Sandboxed import/build/types matrix, `next` canary, stale downgrades | Isolation reviewed; `verified` flag live | ✅ matrix and gate live; canary channel live, empty until `next` is newer than stable |
| **M5 Check my app + CLI** | Lockfile parsers, browser tool, CLI (`pnpm check:app`; publish waits on npm org + token in #127) | npm/pnpm/yarn lockfiles parse; blockers match the dataset | ✅ CLI and `/check/`: npm, pnpm and Yarn lockfiles |
| **M6 Community + push model** | Attestation flow, reusable Action, needs-help view | 3 maintainers have attested or corrected entries | 🚧 needs-help live; reusable workflow self-tested; evidence hosts and reachability checked; 3 attestations outstanding |
| **M7 Sustain** | Quarterly rules review, dependency hygiene, succession | Second maintainer onboarded; runbook exercised | ⬜ owner: #10 |
| **M8 Full ecosystem coverage** | Catalogue every project on the official Solid ecosystem page; track every npm package in scope; scale collect, API and smoke; keep the catalog current | 156/156 dispositions; 128 tracked packages; budgets measured and re-based; all 156 visible on the site; weekly sync proposes changes for review | 🚧 156 dispositions done, 128 packages tracked, budgets measured; site and sync shipped |

## Status snapshot (2026-12-15)

- **Ecosystem coverage.** The official Solid ecosystem page lists 156 projects.
  [`registry/catalog.yml`](../registry/catalog.yml) records a disposition for
  every one: 120 tracked, 28 catalog-only, 7 out-of-scope, 1 superseded and no
  candidates left, which is 124 catalogued registry packages. Four npm-only
    TanStack adapters (router, start, form, db) bring the registry to 128. The one
  page card that is not tracked is `Flowbite SolidJS`, a setup guide for a
  Tailwind plugin. The built API is 108.1 KiB gzip at 128 records (137
  endpoints, largest 2.3 KiB), inside the 150 KiB budget, so no re-base was
  needed; collect takes 52 s with `--scan` of the 30-minute timeout and does not
  shard. Nightly Verify plans 20 cells, so a full
  pass takes about 7 nights; the rotation tests never-tested packages first,
  then the longest wait. See [ADR 0009](adr/0009-pipeline-scale-at-124.md).
  `pnpm catalog:check` enforces the ledger in CI. A weekly `Catalog sync`
  workflow now parses the rendered page (156 projects, 236 cards), resolves new
  entries by exact name or repository match, and pushes a proposal to
  `automation/catalog-sync` plus one issue. It never merges or promotes, and it
  does not need the disabled Actions PR setting; see
  [the automation research](research/2026-12-ecosystem-automation.md).
- Published edition: 128 tracked packages — 53 `ready`, 4 `prerelease`, 17
  `blocked`, 54 `unmaintained` — checked against Solid `2.0.5`. `@suid/material`
  crossed the 18-month window on 2026-12-14 and became `unmaintained`.
- Publish gate: the 14-day gate was met and manual Verify dispatches with
  `publish: true` folded a 20-cell batch on 2026-12-15 (eight `ready` packages
  moved to `verified`) and a second 20-cell batch on 2026-12-16; the control log
  now holds 19 clean days in a row. The design's `--skip-audit` bootstrap exists
  but CI never passes it. The recording lag that made the nightly API check red
  is cleared: the check now runs in its own `Live API` workflow rather than
  inside Verify.
- Solid `2.0.5` landed on 2026-12-06 with an export surface identical to
  `2.0.4`, so the rules stay at `2026.11.1` and only the recorded versions
  moved. The edition, controls and blocked-package note were regenerated
  against it; the 2026-12-06 scheduled run failed only because that note was
  still stamped `2.0.4`, not because a control misbehaved, and the 2026-12-07
  run is green end to end.
- Fixture refresh permission: the repository's Actions setting now allows
  workflows to create pull requests, so the automatic fixture refresh can open
  its `automation/api-fixture` pull request instead of filing the `ci:` blocker;
  a blocked refresh still owns that issue and appears on `/health/`. The second
  maintainer search is open (#10).
- The canary channel is published at `/api/v1/canary.json`: the latest smoke
  cell per package against `solid-js@next`, rebuilt daily. It is advisory and
  separate from the dataset, so it can never change a status. The first
  dispatched run (2026-12-06) planned 0 cells: npm's `next` is `2.0.0-rc.23`,
  behind stable `2.0.4`, and the planner refuses a tag that is not newer than
  stable. The channel is valid and empty until a real canary is planned.
- The canary is surfaced where a reader meets it: each package page shows its
  own `next` cell (advisory), and both the cell and `/health/` mark a result or
  channel older than 48 hours as stale, so a stopped Canary workflow no longer
  looks like a pass.
- `/needs-help/` lists the published edition's blocked packages by weekly
  downloads with the reason, upstream work, attestation state and migration
  link. The committed fixture snapshot matches the published edition after the
  `@suid/material` record, index row and counts were refreshed.
  Attestation
  claims now require an allowlisted public evidence host, a namespaced handle
  and a real expiry date; CI probes the links, and a manual self-test runs the
  reusable workflow against a committed consumer fixture. M6 is waiting on
  maintainer attestations, not tooling.
- The deployed API check now separates schema drift from a stale recorder, so an
  old recording is not filed as a contract change. It runs as its own `Live API`
  workflow (05:10 UTC), so a stale fixture no longer makes a green smoke matrix
  look like a failed one.
- A daily `Fixture drift` workflow compares `fixtures/dataset` with the edition
  on the `data` branch and keeps one issue open while statuses, `verified` flags
  or counts disagree. The fixture is what CI builds the site from, so the check
  catches a snapshot that makes tests green against an answer production does
  not serve. `pnpm fixtures:drift --check` is the local form.
- The smoke planner has a hard 256-cell ceiling and a stable
  `--shard <index>/<count>` split by package-name hash, so a larger tracked set
  cannot emit a matrix GitHub would reject; both dispatch forms expose it as an
  optional input. Verify and Canary both run
  Harden-Runner in `block` mode; `harden-egress-trial.yml` proves the allowlist
  against a full import/build/types cell and an artifact upload before a change
  reaches either workflow.
- Every external action in `.github/workflows/` is pinned to a full commit SHA
  with a version comment. A `Workflow lint` workflow runs actionlint on workflow
  changes, and a test rejects a tag pin, so a mutable tag cannot return by
  accident.
- Attestation evidence has a second, stronger check: `pnpm evidence:runs`
  resolves a cited GitHub Actions run through the API, requires the run to
  belong to the repository in the link, and requires a successful conclusion.
  `pnpm evidence:check` remains the reachability probe in CI.
- CLI install docs no longer point at the taken unscoped npm name. The release
  decision is recorded in [ADR 0007](adr/0007-cli-package-scope.md):
  `@solid-ground/cli`, owned by JoeyHammoth, first version `0.1.0`. The package
  bundles to one file with no runtime dependencies and ships a dataset snapshot;
  CI packs, installs and runs it. The publish workflow is manual-only, defaults
  to a dry run, runs from `main` in the protected `npm` environment, and waits on
  an npm organisation and `NPM_TOKEN`. Until the first publish, `pnpm check:app`
  from a clone remains the documented command. See
  [`release-cli.md`](runbooks/release-cli.md).

## Good next tasks

- M8: start the pilot in [the coverage plan](plans/2026-12-ecosystem-coverage.md):
  the 20 highest-download candidates, then measure collect and the API at 34
  packages before adding the rest. When the workflow is enabled, review its
  first proposal with [the catalog-sync runbook](runbooks/catalog-sync.md).
- M6: the first three maintainer attestations or corrections, and outreach to
  the maintainers named in the drafts in
  [`docs/outreach/2026-12-blocked-packages.md`](outreach/2026-12-blocked-packages.md);
  record each send and reply in
  [`docs/outreach/TRACKING.md`](outreach/TRACKING.md).
- Canary: plan a real `next` batch once Solid publishes a prerelease ahead of
  stable; the channel and its package-page surface are ready.

Issues labelled [`good first issue`](https://github.com/JoeyHammoth/SolidGround/labels/good%20first%20issue)
are scoped for newcomers.
