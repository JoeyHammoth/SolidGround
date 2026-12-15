# Full ecosystem coverage implementation plan

> **For agentic workers:** read `registry/catalog.yml` and
> `docs/research/2026-12-solid-ecosystem-coverage.md` before starting any task.
> Each task ends with a command whose output is the gate.

**Goal:** give every one of the 156 projects on the official Solid ecosystem
page a disposition, and every npm package in scope a dated, evidence-backed
record, without weakening a single existing check — and keep the page-to-catalog
ledger current with a reviewed weekly sync instead of a manual pass.

**Architecture:** the page is a catalogue, not a package list. A new
`registry/catalog.yml` records one entry per project with one of five
dispositions. Only `candidate` entries become registry packages. The registry
stays the single input to collect, scan, engine, site and API; the catalog is a
scope ledger checked by `pnpm catalog:check` and refreshed from the page by
`catalog:sync`, which proposes changes on a branch and never merges them.

**Tech stack:** TypeScript, pnpm 9.15.4, YAML registry, Ajv schemas, Astro static
site, GitHub Actions.

**Spec:** [the coverage research note](../research/2026-12-solid-ecosystem-coverage.md)
and [the methodology](../METHODOLOGY.md).

## Global constraints

- The tested Solid version is `2.0.5`; rules stay at `2026.11.1` unless a
  verified rule change is in the same PR.
- A declaration is not a verdict. Never hand-write a status, `verified` flag or
  evidence level into a record.
- No check gets weaker. A budget or ceiling may rise only with a measurement in
  the PR, and the measured value plus headroom stays in the diff.
- Add packages in batches of at most 20 registry files per PR.
- Every new package is a YAML file under `registry/packages/` and one `candidate`
  → `tracked` disposition flip in `registry/catalog.yml`, in the same PR.
- Do not add a package whose latest version declares no `solid-js` or
  `@solidjs/*` dependency. Record it as `out-of-scope` with a reason instead.
- Unscoped names superseded by a scoped package become `supersededBy`, not a
  second tracked package.
- Catalogue entries are links. They carry no status, badge, percentage or API
  record.

## Current position (2026-12-11)

| Measure | Value |
|---|---|
| Projects on the official page | 156 |
| Catalogued with a disposition | 156 |
| Projects already tracked | 10 cards, 12 registry packages (the primitives family covers 3) |
| Tracked registry packages today | 14 |
| Candidates to add | 111 |
| Tracked packages when every candidate lands | 125 |
| Candidates with at least 500 weekly downloads | 36 (22 more have no recorded download figure yet) |
| Catalog-only projects (tools, starters, sites) | 27 |
| Out of scope (no declared Solid dependency) | 7 |
| Superseded page entries | 1 (`solid-element` → `@solidjs/element`) |
| Catalog sync | Implemented; the 2026-12-11 live check found no drift (156 projects, 236 cards) |

Measured baseline: the built API is 16.4 KiB gzip across 23 files for 14
records, and one record is about 1.0 KiB gzip. The landing-page budgets are
150 KiB JS and 50 KiB CSS; the API budget is 25 KiB per endpoint and 150 KiB
total. A nightly Verify batch is 3 cells by default, has a 256-cell ceiling, and
the Collect job has a 30-minute timeout.

## Phase 0 — scope ledger and gates (this change)

### Task 1: Publish the catalogue

**Files:**
- Create: `registry/catalog.yml`
- Create: `packages/schema/src/catalog.ts`
- Create: `packages/schema/test/catalog.test.ts`
- Create: `scripts/catalog.ts`
- Modify: `packages/schema/src/index.ts`
- Modify: `package.json`
- Modify: `.github/workflows/ci.yml`

- [ ] Add one entry per page project with `title`, `url`, `pageCategories`,
  `npm`, `disposition`, and a `reason` or `replacement` where the disposition
  needs one.
- [ ] Validate with `pnpm catalog:check`. Expected: `156 projects (10 tracked,
  111 candidate, 1 superseded, 7 out-of-scope, 27 catalog-only); 14 registry
  packages covered.`
- [ ] Add the same command to CI after `pnpm run validate registry fixtures`.

### Task 2: Record the plan in the live docs

**Files:**
- Modify: `docs/ROADMAP.md`
- Modify: `docs/METHODOLOGY.md`
- Modify: `docs/ARCHITECTURE.md`
- Modify: `CONTRIBUTING.md`
- Modify: `docs/runbooks/collect.md`

- [ ] Add milestone M8 with the exit criteria in this plan.
- [ ] State the catalogue rules in the methodology and the scale limits in the
  architecture.
- [ ] Run `pnpm catalog:check && pnpm validate registry fixtures && pnpm typecheck`.
  Expected: all exit 0.

## Phase 1 — pilot: 20 highest-download candidates

The pilot proves the whole path at 34 tracked packages before 91 more entries
exist. It is deliberately one PR.

**Packages:** `solid-transition-group`, `solid-refresh`, `terracotta`,
`@thisbeyond/solid-dnd`, `esbuild-plugin-solid`, `@ark-ui/solid`, `solid-icons`,
`solid-color`, `solid-chartjs`, `solid-styled-components`, `solid-apexcharts`,
`solid-mdx`, `@rnwonder/solid-date-picker`, `solid-custom-scrollbars`,
`solid-markdown`, `solid-zustand`, `@thisbeyond/solid-select`, `solid-tiptap`,
`@pdfslick/solid`, `solid-jsx`.

### Task 3: Add the pilot registry files

**Files:**
- Create: `registry/packages/<slug>.yml` for each package above (20 files).
- Modify: `registry/catalog.yml` (20 `candidate` → `tracked` flips).
- Test: the reconciliation rule is unit-tested in
  `packages/schema/test/catalog.test.ts`; the data entry itself is checked by
  `pnpm catalog:check`.

Interfaces:
- Registry entry: `{ name, category, tracked: true, family, aliases,
  supersededBy, alternatives, notes, attestations }`.
- Catalog entry: `CatalogEntry` in `packages/schema/src/catalog.ts`.

- [ ] Flip the 20 catalog dispositions first. Run `pnpm catalog:check`.
  Expected: FAIL, with one `has no registry file` message per package.
- [ ] Add the 20 registry files. Run `pnpm catalog:check`. Expected: PASS.
- [ ] Run `pnpm catalog:check && pnpm validate registry fixtures && pnpm typecheck`.
  Expected: all exit 0.
- [ ] Commit.

### Task 4: Collect and inspect the pilot

- [ ] Run `pnpm dataset --out /tmp/sg-pilot --scan`. Record the wall-clock time
  and any `scan skipped` lines in the PR.
- [ ] Run `pnpm validate /tmp/sg-pilot`.
- [ ] Check every new record by hand against its npm page: latest version,
  declared range, status, reasons. A status that disagrees with the evidence is
  a bug in the rules or the entry, not something to hand-edit.
- [ ] Build the site against the pilot data:
  `DATA_DIR=/tmp/sg-pilot pnpm site:build && pnpm size && pnpm a11y && pnpm links`.
  Record the API gzip total. Expected: no failures at 34 packages.

### Task 5: First smoke pass for the pilot

- [ ] Dispatch Verify with `packages` set to the 20 pilot names and
  `max-cells=20`.
- [ ] Confirm the report job records 20 cells and the control gate is unchanged.
- [ ] Do not publish the batch. The pilot is about throughput, not folding.

**Exit criteria:** 34 tracked packages, catalog and registry agree, CI green,
collect time and API size recorded, first smoke pass complete.

## Phase 2 — the rest of Tier 1 (36 known ≥500 weekly)

### Task 6: Add the remaining 16 Tier 1 packages

The 16 not in the pilot: `solid-heroicons`, `solid-confetti-explosion`, `@tsparticles/solid`,
`@motionone/solid`, `solid-slider`, `phosphor-solid`, `solid-hcaptcha`,
`solid-dnd-directive`, `@minht11/solid-virtual-container`, `solid-map-gl`,
`solid-styled-jsx`, `@comvi/solid`, `classy-solid`, `solid-services`,
`solid-firebase`, `solid-simple-popover`.

- [x] Repeat Task 3 in one batch, including the catalog flips.
- [x] Repeat Task 4. Gate: at 50 packages, collect stays under 20 minutes and
  the API stays under 150 KiB gzip. If either fails, stop and do Phase 4's
  measurement task before adding more.

### Recorded results (2026-12-12)

- **Collect.** 34 records in 19.7s (pilot); 50 records in 23.5s (this batch).
  `pnpm validate` passed on both outputs. The gate is 20 minutes.
- **Site at 50 packages.** 58 pages built; API 59 endpoints, **46.2 KiB gzip**
  total, largest endpoint 1.7 KiB; landing JS 0.0 KiB, CSS 8.9 KiB. `a11y` is
  clean on 58 pages and 1027 internal links resolve. The gate is 150 KiB.
- **Smoke (Task 5).** Verify planned **9** package cells, not 20, and the run
  was green. That is the planner working as designed: a cell is only planned
  when the record has a `recommendedVersion`, and 11 of the 20 pilot packages
  are `blocked` or `unmaintained` on Solid 2 and so have none. The pilot's
  cells are recorded; the 20-cell pass needs those 11 to publish a version that
  admits `solid-js@2` first. The `max-cells=20` cap was never hit.
- **Catalog.** 46 tracked, 75 candidate, 1 superseded, 7 out-of-scope, 27
  catalog-only; 50 registry packages covered.

## Phase 3 — Tier 2 and the full page (75 remaining candidates)

### Task 7: Batch the long tail by category

**Files:** 75 registry files and 75 catalog flips, in PRs of at most 20.

Order: `ui-components` (largest), then `primitives`, `data-fetching`, `state`,
`forms`, `styling`, `build-tools`, `testing`, `devtools`, `other`. Within a
category, order by weekly downloads and leave nulls last.

- [x] After each batch: `pnpm catalog:check && pnpm validate registry fixtures &&
  pnpm typecheck && pnpm test`.
- [x] After the final batch: `pnpm catalog:check` reports `124 registry packages
  covered` and zero candidates. The plan projected 125; `Flowbite SolidJS` is
  the one page card with no Solid package of its own (a Tailwind plugin's setup
  guide), so it is `catalog-only` with that reason instead.
- [x] Do not add the 28 catalog-only projects or the 7 out-of-scope packages as
  registry entries. Their disposition and reason are the deliverable.

### Task 8: Optional npm-only packages

`@tanstack/solid-router`, `@tanstack/solid-start`, `@tanstack/solid-table`
(already a page candidate), `@tanstack/solid-form` and `@tanstack/solid-db` are
not page projects. Add them only after the 156 are complete, as a separate
decision with the same evidence path. They are not part of M8's exit criteria.

- [x] Added the four that were missing on 2026-12-13. `@tanstack/solid-table`
  was already a tracked page project, so the batch is router, start, form and
  db. Each is `family: null` and appears in the catalog's `UNLISTED` allowlist
  with its reason, because none is on the official page. Registry: 128 files.

| Package | Category | Latest | Weekly downloads | Declared `solid-js` |
|---|---|---|---|---|
| `@tanstack/solid-router` | `routing` | `1.170.44` | 283,241 | `^1.9.10` |
| `@tanstack/solid-start` | `meta-frameworks` | `1.170.1` | 178,605 | `>=1.0.0` |
| `@tanstack/solid-form` | `forms` | `1.33.6` | 55,438 | `^1.9.9` |
| `@tanstack/solid-db` | `data-fetching` | `1.0.0-rc.1.8` | 12,625 | `^1.9.0` |

Measured 2026-12-13 from npm packuments and the last-week downloads endpoint.
All four ranges exclude `solid-js@2`, so the engine reports them `blocked` or
`prerelease`; being tracked is not an endorsement.

## Phase 4 — pipeline scale

### Task 9: Decide whether Collect needs sharding

**Files:**
- Modify: `packages/collector/src/cli.ts` and `packages/collector/src/index.ts`
  only if the measurement demands it.
- Modify: `.github/workflows/collect.yml` only with the same evidence.

- [x] Measure one full run at 50 and at 125 packages; record minutes, npm
  response sizes, and peak memory in the PR.
- [ ] If the 125-package run exceeds 20 minutes, add a `--shard i/n` input that
  partitions registry entries by name hash, and a matrix job that uploads
  partial datasets merged by the existing publish job. Keep the merge
  deterministic and schema-validated.
- [x] If it stays under 20 minutes, change nothing and record the number in
  `docs/runbooks/collect.md`.

### Task 10: Re-base the API budget with a measurement

At 125 records the projected API total is about 136 KiB gzip (measured 16.4 KiB
at 14, about 1.0 KiB per record, plus index growth). That leaves roughly 14 KiB
of the 150 KiB budget.

- [x] Measure the built total at 100 tracked packages.
- [ ] If the total exceeds 120 KiB, raise the total budget in `scripts/size.ts`
  to 256 KiB in its own PR. Report the measured value, the projected value at
  125, and the new headroom. Do not raise the 25 KiB per-endpoint ceiling.
- [x] Record the decision in an ADR under `docs/adr/` —
  [ADR 0009](../adr/0009-pipeline-scale-at-124.md).

### Task 11: Define smoke rotation

The matrix ran 3 cells a night by default. At 125 packages that was 42 nights
for one pass; at 20 it is 7 nights.

- [x] Change the Verify input default and the scheduled plan cap to 20 cells.
- [x] Order cells: never-tested first, then the oldest `smokeAt`, then highest
  weekly downloads. The existing `planBatch` already skips fresh cells; add the
  ordering as a tested comparator (`compareRotation`).
- [x] Keep the 256-cell ceiling, the control gate and the manual publish.
- [x] Run one 20-cell scheduled batch and confirm the report and history jobs.

### Recorded results (2026-12-12, Phases 3–4)

- **Batches.** 75 candidates landed in four PRs of 19, 20, 20 and 15 registry
  files (#178–#182). Each ran `catalog:check`, `validate registry fixtures`,
  `typecheck` and the full `test` suite before review, and CI was green on each.
  Two npm mappings were corrected on the way: `solidstart-urql` →
  `@urql/solid-start` and `Solid Devtools` → `@solidjs/start-devtools`.
- **Catalog.** `156 projects (120 tracked, 0 candidate, 1 superseded, 7
  out-of-scope, 28 catalog-only); 124 registry packages covered.` The 124 is the
  plan's 125 minus `Flowbite SolidJS`, whose page card is a Tailwind plugin's
  setup guide rather than a Solid package.
- **Collect at 124.** 49.3 s and 124 validated records (was 23.5 s at 50), well
  inside the 30-minute timeout, so no sharding ([ADR
  0009](../adr/0009-pipeline-scale-at-124.md)).
- **Site at 124.** 133 pages; API 133 endpoints and **105.3 KiB gzip** total,
  largest endpoint 2.3 KiB; landing JS 0.0 KiB, CSS 8.9 KiB. Below the 120 KiB
  trigger, so the 150 KiB budget and the 25 KiB per-endpoint ceiling stand.
- **Smoke rotation.** One batch with the default cap and no `packages` input:
  20 package cells plus the 3 controls, `23 results, controls passed`, and the
  report and control-history jobs green. The batch led with never-tested
  packages from the new batches, which is the rotation working.

### Recorded results (2026-12-13, Task 8 and the fixture refresh)

- **Registry.** The four missing npm-only TanStack adapters landed in #186, so
  `catalog:check` reports `128 registry packages covered`. `@tanstack/solid-table`
  was already a page project; the four new files are router, start, form and db.
- **Collect at 128.** 52.3 s with `--scan` and 128 validated records, statuses
  `53 ready / 4 prerelease / 18 blocked / 53 unmaintained` — the same counts as
  the edition published at 10:26 UTC. Still far inside the 30-minute timeout.
- **Site at 128.** 137 pages; API 137 endpoints and **108.1 KiB gzip** total,
  largest endpoint 2.3 KiB; landing JS 0.0 KiB, CSS 8.9 KiB. Below the 120 KiB
  re-base trigger, so the budget and the 25 KiB per-endpoint ceiling stand.
- **Fixture.** `fixtures/dataset` is refreshed to the 128-record published
  edition; `pnpm fixtures:drift --check` reports `fixture matches ... 128
  record(s)`. `events.ndjson` deliberately stays the curated seven-kind fixture
  that `site/test/events.test.ts` needs, because the drift check compares
  records, statuses, `verified` flags and counts, not events.
- **Pilot re-check.** 8 of the 20 pilot packages still have no
  `recommendedVersion` after the 124-package collect: `solid-transition-group`
  (`^1.6.12`), `@thisbeyond/solid-dnd` (`^1.5`), `solid-chartjs` (`^1.7.5`),
  `solid-styled-components` (`^1.4.4`), `solid-mdx` (`^1.2.6`),
  `solid-custom-scrollbars` (`^1.4.1`), `solid-markdown` (`^1.6.0`) and
  `@thisbeyond/solid-select` (`^1.8`). None has published a version that names
  Solid 2, so no cell can be planned for them; the other 12 are planned.
- **README.** It carries no package count, so Task 13's "README scope sentence"
  had nothing to update; the counts live in the ROADMAP snapshot, this plan and
  `registry/catalog.yml`.

## Phase 5 — the catalogue surface

### Task 12: Show all 156 projects without inventing statuses

**Files:**
- Create: `site/src/pages/ecosystem/index.astro`
- Create: `site/src/lib/catalog.ts`
- Modify: `site/src/layouts/Base.astro` (navigation)
- Test: `e2e/ecosystem.spec.ts`

- [x] Render the catalog grouped by page category. Each row shows the title, a
  link, the disposition, and for tracked packages a link to the package page.
  Catalog-only and out-of-scope rows say why in one sentence. Candidates show
  their npm name and that they are queued: the page cannot link a package page
  that does not exist yet.
- [x] Never render a status chip, badge or compatibility percentage for a
  catalog-only project.
- [x] Add the page to `lighthouserc.json` and the a11y/link checks.
- [x] Test: a catalog-only project renders its reason and no `.status` element.

### Task 13: Finish the docs and baselines

- [x] Update README's scope sentence and ROADMAP's snapshot to the final counts.
  README carries no package count; the ROADMAP snapshot was refreshed to the
  128-record edition in #188 and its counts to 17 blocked / 54 unmaintained in
  #206.
- [x] Regenerate the Linux visual baselines with the `Visual baselines`
  workflow; do not regenerate them on macOS. Done in #188 and refreshed after
  the fixture change in #206.
- [x] Run `pnpm run ci` and attach the result to the final PR. CI green on
  #198, #200 and #210.

## Phase 6 — keep the catalogue current

### Task 14: Sync the page into a reviewed proposal

**Files:**
- Create: `scripts/lib/ecosystem.ts`
- Create: `scripts/catalog-sync.ts`
- Create: `scripts/test/catalog-sync.test.ts`
- Create: `scripts/test/fixtures/ecosystem.html`
- Create: `.github/workflows/catalog-sync.yml`
- Create: `docs/research/2026-12-ecosystem-automation.md`
- Create: `docs/adr/0008-catalog-sync.md`
- Create: `docs/runbooks/catalog-sync.md`
- Modify: `package.json`

- [x] Parse the server-rendered page structurally with `jsdom`; merge the 236
  category cards into 156 unique projects and fail the run below 100 projects or
  above a 20% removal.
- [x] Diff by URL and update only the page-owned fields (title, categories),
  preserving npm mappings, dispositions, reasons and families.
- [x] Resolve new projects by exact package name or exact repository match;
  unresolved projects stay `catalog-only` with a reason. A resolved package is
  proposed with a registry file and a `tracked` row so the branch reconciles;
  merging is still the promotion. Never guess from a search title.
- [x] Publish the proposed catalog and registry files to
  `automation/catalog-sync` and one issue, using `contents: write` and
  `issues: write` only. Do not depend on the disabled Actions PR setting and do
  not auto-merge.
- [x] Cover duplicate cards, additions, removals, category changes, merge
  preservation, resolution and registry proposals with tests.
- [x] Leave the 111 existing candidates on the phased rollout; do not
  bulk-promote them from the sync, which would bypass the pilot, batch and
  measurement gates.
- [x] Run the workflow once on `main` and confirm it opens no issue when the
  catalog matches. Gate: `pnpm catalog:sync -- --html <saved page>` reports no
  change, `pnpm vitest run scripts/test/catalog-sync.test.ts` passes 22 tests,
  and `pnpm catalog:check` stays green. `Catalog sync` run 49440362301
  succeeded on 2026-12-15 with no open catalog issue.

## Review focus

These are the failure modes most likely to bite a reader or an operator, and
each has a task that pins it:

1. A catalog-only project rendered with a compatibility status. Task 12's e2e
   test asserts no status element.
2. A tracked package missing from the registry after a catalog flip.
   `catalog:check` fails in CI (Task 1).
3. A 429 or timeout during Collect at 125 packages. Task 9 measures before the
   timeout changes, and Task 6 stops the rollout if 50 packages exceed 20
   minutes.
4. The API exceeding its total budget with a green build. Task 10 measures at
   100 and re-bases explicitly.
5. A low-download package starving behind fresh high-download ones in the smoke
   rotation. Task 11's comparator puts never-tested first.
6. A page markup change silently truncating the catalog. Task 14's count and
   removal guards fail the sync instead of writing a partial ledger.
7. An automated npm mapping attaching the wrong package. Task 14 trusts exact
   names and repository matches only, and leaves the rest unresolved.

## Decisions still to record

| Decision | When | Proposed default |
|---|---|---|
| API total budget | Task 10, at 100 tracked | 256 KiB gzip, per-endpoint 25 KiB unchanged |
| Collect sharding | Task 9, at 125 measured | Add sharding only above 20 minutes |
| Smoke rotation | Task 11 | 20 cells/night, never-tested first |
| Catalog is link-only | Task 12 | No statuses for catalog-only projects |
| Catalog sync delivery | Task 14 | Weekly branch + issue; no auto-merge, no PR-setting dependency |
