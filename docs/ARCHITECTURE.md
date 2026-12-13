# Architecture

Solid Ground is a static site plus an open dataset. There is no server, no
database and no secret beyond `GITHUB_TOKEN`. The full design rationale lives in
[`docs/design/solid-ground-design.md`](design/solid-ground-design.md); this page
is the implementation map.

## Pipeline

```text
registry/*.yml   rules/*.yml
      │                │
      ▼                ▼
   ┌──────────────────────┐
   │ collect (npm facts)  │  conditional GETs, provenance, fingerprints
   └──────────┬───────────┘
              ▼
   ┌──────────────────────┐
   │ scan (parse tarballs)│  never executes package code
   └──────────┬───────────┘
              ▼
   ┌──────────────────────┐
   │ verify (sandboxed)   │  no secrets, read-only token, egress allowlist
   └──────────┬───────────┘
              ▼
   ┌──────────────────────┐
   │ engine (pure)        │  status + confidence + reasons
   └──────────┬───────────┘
              ▼
   schema-validated JSON ──► `data` branch (audit trail)
              │
              ▼
   Astro build ──► GitHub Pages: site, /api/v1, /badges, feed
              ▲
        CLI / check-my-app
```

Stages communicate only through schema-validated JSON. The only job allowed to
write is the publish job, and only to the `data` branch. Jobs that touch package
contents never hold a write token.

## Repository layout

| Path | Contents |
|---|---|
| `registry/packages/*.yml` | Human-curated scope, category, family, aliases, attestations |
| `registry/catalog.yml` | One disposition per project on the official Solid ecosystem page; scope, not evidence |
| `registry/categories.yml` | Public taxonomy |
| `rules/status-policy.yml` | Versioned decision thresholds and staleness windows |
| `rules/removed-apis.yml` | Curated replacement hints (detection is dynamic) |
| `rules/discovery.yml` | npm search queries and noise filters |
| `rules/solid-packages.yml` | Solid core packages watched by the sentinel |
| `packages/schema/` | Shared types, JSON Schemas, Ajv validator |
| `packages/engine/` | Pure status engine and golden-fixture tests |
| `packages/collector/` | npm and GitHub clients, normalisation, dataset builder |
| `packages/scanner/` | Static import analysis (planned, M3) |
| `packages/smoke/` | Batch planning, the sandbox runner, controls, result folding, publish and control history for the verify matrix (M4, phase 0) |
| `packages/cli/` | `solid-ground check` dependency checker and the generated blocked-package audit; bundled to `dist/index.js` with esbuild so the pending npm package has no runtime workspace dependencies (#127) |
| `site/` | Astro static site and generated API routes |
| `fixtures/` | Recorded evidence and the golden dataset used by tests and CI |
| `docs/` | Methodology, architecture, ADRs, research notes |

## Data flow

| Layer | Written by | Read by |
|---|---|---|
| Facts | collector | engine, site |
| Scan findings | scanner | engine, package page |
| Smoke results | verify matrix (manual publish) | engine, package page, health page |
| Smoke control log | verify matrix `history` job | health page, `smoke:status` |
| `packages/*.json` | engine | site, API, CLI |
| `index.json` | engine | table, search, CLI |
| `meta.json` | engine | banner, health page, third parties |
| `solid.json` | sentinel/collector | engine, site |
| `events.ndjson` | engine, appended by collect | changes feed, Atom feed |

Events are derived by diffing an edition against the one already published on
the `data` branch, so history is never re-derived from scratch. Package events
(`new`, `status`, `version`, an expired `attestation`) come from `diffRecords`;
dataset events (`solid`, `rules`, `anomaly`) come from diffing `meta.json`. Every
line is validated against `change-event.schema.json`, and events older than
twelve months are compacted into one `summary` per calendar month.

The dataset is normalised (sorted keys, stable formatting), so a git diff shows
exactly which facts changed.

Every external action in `.github/workflows/` is pinned to a full commit SHA
with a version comment; Dependabot updates the pins weekly, `Workflow lint` runs
actionlint on workflow changes, and `packages/cli/test/action-pins.test.ts`
fails a tag pin. A tag is mutable, and these jobs run with repository
credentials.

## Coverage and scale

The registry is no longer the only scope input. [`registry/catalog.yml`](../registry/catalog.yml)
lists every project on the official Solid ecosystem page and gives each one a
disposition: `tracked`, `candidate`, `superseded`, `out-of-scope` or
`catalog-only`. Only `candidate` entries become registry files, and the two move
together: `scripts/catalog.ts` reconciles the catalog with `registry/packages/`
in both directions and runs in CI as `pnpm catalog:check`. Catalog-only projects
never enter collect, the engine or the API, so they cannot acquire a status.

The page is watched weekly by `Catalog sync`, which parses the server-rendered
HTML with `jsdom` (no browser), diffs by URL and preserves every human decision.
New projects are resolved by exact npm name or exact repository match; the
updated catalog and any new registry files are pushed to a bot-owned
`automation/catalog-sync` branch, and one issue links the report and compare
view. The job cannot merge or promote, and it does not depend on the disabled
Actions pull-request setting.

```text
official page (236 cards / 156 projects)
        │ weekly
        ▼
   catalog sync ── diff ──► automation/catalog-sync + issue
        │                              │
        └── count / removal guard      └── human PR review ──► registry/catalog.yml
```

The 2026-12-12 catalogue has 156 projects: 120 tracked, 28 catalog-only, 7
out-of-scope, 1 superseded and no candidates, which is 124 catalogued registry
packages. Four npm-only TanStack adapters (`@tanstack/solid-router`,
`@tanstack/solid-start`, `@tanstack/solid-form` and `@tanstack/solid-db`) were
added on 2026-12-13 and allowlisted in `UNLISTED`, for 128 registry files.
Three limits scale with that number and are measured in the
[coverage plan](plans/2026-12-ecosystem-coverage.md) and
[ADR 0009](adr/0009-pipeline-scale-at-124.md):

| Limit | Measured at 124 packages | Decision |
|---|---|---|
| Collect timeout | 49.3 s of 30 minutes | No sharding; revisit above 20 minutes |
| API gzip budget | 105.3 KiB of 150 KiB, largest endpoint 2.3 KiB | Budget unchanged; re-base at a measured 120 KiB |
| Verify batch | 20 cells a night, 256 ceiling | About 7 nights per pass; rotation is never-tested first |
| Catalog sync | Weekly page fetch; 100-project floor, 20% removal guard | Same guards; a markup change fails the run instead of truncating scope |

A 2026-12-13 refresh added the four npm-only adapters and re-collected at 128:
52.3 s with `--scan`, and a built API of 108.1 KiB gzip over 137 endpoints,
largest 2.3 KiB. The table's decisions are unchanged.

## Public outputs

```text
/api/v1/index.json
/api/v1/packages/<name>.json     # scoped names use "__"
/api/v1/meta.json
/api/v1/solid.json
/api/v1/gate.json                # publish-gate state
/api/v1/validation.json          # deploy-recorded schema validation
/api/v1/events.json
/badges/<name>.json              # Shields endpoint format
/feed.xml
/llms.txt
```

## Current slice (v0.1)

Implemented now: schema + validator, engine + golden tests, npm collector and
dataset builder, CLI checker, Astro dashboard, CI, Pages deploy, and the change
events pipeline behind `/changes/`, `/feed.xml` and `/api/v1/events.json`.

Next: static scanner against the real Solid 2 export surface (M3), sandboxed
smoke matrix (M4), rules-drift review. See the [roadmap](ROADMAP.md) and the
issues on the project board.
