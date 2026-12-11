# ADR 0008: Sync the coverage catalog from the official page

- **Status:** accepted
- **Date:** 2026-12-11

## Context

The coverage catalog lists 156 projects from the official Solid ecosystem page.
New projects appear without notice, and nothing currently updates the catalog
except a manual pass. The page has no JSON API, publishes no Solid 1/2 verdict,
and repeats each project under every category it belongs to (236 cards for 156
projects). The repository setting that lets `GITHUB_TOKEN` create pull requests
is disabled, and the methodology requires a reviewed promotion from `candidate`
to `tracked`.

## Decision

- Watch the **rendered page**, not the upstream TypeScript data file. The page
  is what readers see and what the catalog claims to cover; the upstream file
  contains additional resources and is only an early-warning source.
- Parse it structurally with `jsdom` in a weekly `Catalog sync` workflow, plus
  `workflow_dispatch`.
- Diff by URL; update page-owned fields (title, categories) while preserving
  `npm`, `disposition`, `reason`, `replacement` and `family`.
- Resolve new projects to npm only by exact package name or exact repository
  match. A package with no `solid-js` declaration becomes `out-of-scope`; an
  unresolved project stays `catalog-only` with a reason. When a registry file is
  part of the proposal, the row is written `tracked` so the branch reconciles;
  merging the reviewed PR is the promotion.
- Publish the proposed catalog and registry files to
  `automation/catalog-sync`, then open or update one issue with the report and a
  compare link. Do not open a PR while the repository setting is off, and never
  merge or promote automatically.
- Fail closed: fewer than 100 parsed projects, or more than a 20% removal, fails
  the run unless `--allow-large-change` is passed deliberately.

## Alternatives considered

- **Parse `solid-site/src/ecosystem/utilities.ts`.** Easier to diff, but it is
  not the published contract, contains non-page resources, and still requires a
  TypeScript parser. Rejected as the source of truth.
- **Use Playwright.** The page is server-rendered; a browser adds runtime,
  flakiness and a browser install for no extra data. Rejected.
- **Auto-merge the catalog update.** Cheaper, but a wrong npm mapping or a page
  reorganisation would silently change scope. Rejected by the methodology.
- **Open a PR with a PAT.** Keeps the familiar review surface, but depends on a
  secret that does not exist yet. The branch + issue path works with the
  default token; a PR step can be added later without changing the parser.

## Consequences

- A new page project arrives as a reviewed proposal, usually with a registry
  file ready; a human still decides.
- The workflow needs only `contents: write` and `issues: write`, so it does not
  depend on the disabled PR-creation setting.
- The automation branch is bot-owned and force-updated; the issue is the stable
  place to discuss a proposal.
- The 111 existing candidates stay on the phased rollout. The sync handles page
  changes and new projects; it does not bulk-promote the backlog and bypass the
  pilot, batch and measurement gates.
- A page markup change becomes a red run instead of a silent catalog rewrite.
- Compatibility remains derived from npm, the scanner and smoke; this ADR does
  not make the page an evidence source.
