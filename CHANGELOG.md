# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- The site header carries the npm logo beside the theme control, linked to the
  `@solid-ground/cli` package page. The generated mark is now written to
  `site/public/assets/npm.svg` as well as `.github/assets/npm.svg`.
- `pnpm audit:repos --json` prints the repository audit as a machine-readable
  document — counts, one entry per repository with its packages, the archived
  repositories still carrying a `ready` package, and, with `--known`, the drift
  against `known-missing.json` — while keeping the Markdown report and exit
  codes unchanged. The report also names archived repositories whose packages
  the edition still calls `ready`, and the weekly workflow warns on them: the
  archive flag only reaches a record on the next collect, so a list that
  survives one means the edition is behind. `docs/runbooks/collect.md`
  documents the audit, the regeneration command and the recovery loop.
- `pnpm audit:repos` resolves every tracked package's repository URL against
  the GitHub REST API and reports archived, missing (404) and unreachable
  repositories, with the packages each one serves. The collector has to treat
  these lookups as optional, which made renamed and deleted repositories
  invisible; the report names them for the unmaintained audit. It needs
  `GITHUB_TOKEN`; the weekly `Repository audit` workflow runs it against the
  published edition, puts the report on the run page, opens or updates an
  issue when a repository stops resolving, and closes it once they all resolve
  again. `--write-known` regenerates the site's `known-missing.json` from the
  report, and `--check-known` fails the run when that file disagrees, naming a
  repository that appeared or came back so the entry is added or dropped.
- Package pages show a banner when the upstream repository is archived on
  GitHub, alongside the archive reason the engine already records. The package
  list shows an `archived` pill, and `index.json` rows carry `isArchived`, so
  the JSON API exposes it without a full record fetch.
- The needs-help table marks an archived upstream, and `/llms.txt` explains
  that `upstream.isArchived` and an index row's `isArchived` are repository
  state, not a status, so a `ready` package can still be archived.
- The CLI's `check` report marks an archived upstream in its status column
  (`unmaintained (archived)`), and package pages do not present a repository
  URL the weekly audit found missing as a working link.
- The collector reads each package repository's GitHub `archived` flag into
  `upstream.isArchived`, so an archived upstream is an `unmaintained` reason
  even when the last release is recent. The lookup needs `GITHUB_TOKEN` (or
  `GH_TOKEN` locally), deduplicates shared monorepos (128 packages resolve to
  111 repositories) and fails soft: a missing, renamed or rate-limited
  repository leaves the record unchanged. Collect passes the workflow token to
  the step. Two tracked repositories are archived today, and both were already
  `unmaintained` by release age, so no count moved.
- The registry tracks four npm-only TanStack Solid adapters:
  `@tanstack/solid-router`, `@tanstack/solid-start`, `@tanstack/solid-form`
  and `@tanstack/solid-db`. None is on the official ecosystem page, so each is
  allowlisted in the catalog's `UNLISTED` list with its reason; the catalog
  totals are unchanged. Evidence is in Task 8 of the coverage plan.
- A coverage catalog (`registry/catalog.yml`) records one disposition for each
  of the 156 projects on the official Solid ecosystem page: 10 tracked, 111
  candidates, 27 catalog-only, 7 out-of-scope and 1 superseded. `pnpm
  catalog:check` reconciles the catalog with `registry/packages/` in both
  directions and runs in CI. The phased rollout, including the API and smoke
  budgets, is in `docs/plans/2026-12-ecosystem-coverage.md`.
- A weekly `Catalog sync` workflow compares the official ecosystem page with
  `registry/catalog.yml`, resolves new projects by exact npm name or repository
  match, and pushes a reviewed proposal to `automation/catalog-sync` plus one
  issue. It never merges or promotes, needs only `contents`/`issues` write, and
  fails closed if the page parse drops below 100 projects or removes more than
  20% of the catalog. See `docs/runbooks/catalog-sync.md`.
- The deployed-API check is its own `Live API` workflow at 05:10 UTC instead of
  a job inside Verify. A stale recorded fixture, a broken endpoint or a blocked
  refresh no longer turns a green smoke matrix red; the API run keeps its own
  status, issues and `/health/` recording.
- A daily `Fixture drift` workflow compares `fixtures/dataset` with the edition
  on the `data` branch and keeps one issue open while a status, `verified` flag,
  record set or count differs. The job goes red only when the drift state is new
  to the issue, and closes it when the editions agree. `pnpm fixtures:drift`
  is the local form and `--check` makes it a non-zero exit.
- The smoke planner never emits more than GitHub's 256-job matrix limit and can
  split a plan with `--shard <index>/<count>`: packages are assigned by a stable
  FNV-1a hash of the package name, so a package does not move between shards
  when the tracked set changes. Verify and Canary expose it as an optional
  `shard` dispatch input.
- `harden-egress-trial.yml` exercises the Harden-Runner block-mode allowlist
  against the committed consumer fixture — checkout, pnpm, the npm registry and
  an artifact upload — and against a full `@solidjs/meta` cell (install, Vite
  build, type check). Verify and Canary now run their smoke jobs in `block`
  mode with that allowlist.
- `/needs-help/` lists the packages a contributor can help: blocked and
  in-progress entries ordered by weekly downloads, each with its reason,
  upstream work, attestation state and migration link. It is linked from the
  main navigation and the home page's blocker section.
- Attestation claims now pass rules the JSON schema cannot express: the
  evidence link must be `https://` on GitHub or npm, name a specific run or
  package, carry no credentials; `attestedBy` must be a `github:` or `npm:`
  handle; and `expires` must be a real calendar date. `pnpm evidence:check`
  probes the links in CI, failing on a missing link and warning when a host
  refuses an anonymous probe.
- A manual `Reusable workflow self-test` calls the Solid 2 workflow against
  `fixtures/reusable-consumer` whenever the workflow, fixture or self-test
  changes, so the push model is exercised end to end rather than only reviewed.
- Package pages show their advisory `next`-channel cell, and a canary cell or
  channel older than 48 hours is marked stale on the package page and
  `/health/`. The canary keeps the previous result when a batch produces no
  artifact, so an old cell has to read as "nothing has run", not as a pass.
- The M6 push model starts with a reusable `Solid 2 compatibility` workflow:
  maintainers call it from their own CI to pin `solid-js` to the stable and
  `next` lines and run their test suite, then cite the run as attestation
  evidence. `docs/runbooks/maintainers.md` documents the registry shape, the
  90-day expiry, the workflow inputs and what the project does not trust.
- A daily `Canary` workflow runs the sandboxed matrix against `solid-js@next`
  only and writes `smoke/canary.json`, published at `/api/v1/canary.json`. It
  is advisory and never touches a package record, so a failing prerelease
  cannot change a status. A batch that loses one cell keeps that package's
  previous canary result instead of dropping it. A `next` tag that is not
  newer than stable plans no cells: npm kept `2.0.0-rc.23` on `next` beside
  `2.0.4`, and that is not a canary.
- The lockfile parsers moved to `@solid-ground/lockfiles`, shared by the CLI and
  the browser checker. `/check/` now accepts a pasted or chosen
  `package.json`, `package-lock.json`, `pnpm-lock.yaml` or `yarn.lock`; the
  YAML parser loads on demand, and nothing is uploaded.
- CI runs axe-core over every built page (`pnpm run a11y`) after the site
  build, failing on WCAG A/AA violations. The check reads the static HTML in
  jsdom rather than downloading a browser; colour contrast needs real layout and
  stays out of scope until a browser check exists.
- `solid-ground check` reads `pnpm-lock.yaml` and `yarn.lock` as well as
  `package.json` and npm lockfile v2/v3, including Yarn classic and berry. It
  only needs package names, so it parses the lockfile instead of installing it.
- A daily `Rules drift` workflow rebuilds the Solid 2 export surface from the
  published packages and compares it with `rules/solid2-surface.json`. When a
  name or version moves it opens one `rules: …` issue naming the added and
  removed exports; rules are never rewritten automatically, and the issue closes
  when the committed surface matches again.
- A recorded `/api/v1/api-check.json` that has gone stale now gets its own
  issue, `api: the recorded deployed-API check is stale`, instead of the
  schema-drift issue. Every published document still validates in that state,
  so the old title made an operator look for a contract change that did not
  exist. `pnpm check:live` reports the two kinds separately and the workflow
  routes them; the recorder issue goes red only when its state is new to it.
- The blocked-package audit job goes red only when the stale state is new to
  its issue — the issue was created or received a changed comment. A state the
  issue already records leaves the run green, so a scheduled run no longer
  fails every night over a note someone is already tracking.
- `pnpm check:live` compares the check timestamp `/api/v1/gate.json` republishes
  with the one `/api/v1/api-check.json` owns. Both are static files from one
  build, so a deploy that served them out of step now fails instead of letting
  the gate's fixture look newer than the recorded check behind it.
- The header badge's tooltip names how old the recorded API check is and, past
  the nightly window, says the recorder may have stopped. The badge is the only
  place every page shows, so a quiet `live API` job is visible from anywhere,
  not just `/health/`.
- A test builds the site from a dataset whose recorded API check is three days
  old and asserts the published `/health/` banner: the helper was covered, but
  only the built page proves the warning reaches a reader.
- `/llms.txt` names the recorded API check's time and age, and says when it is
  older than the nightly window, so an agent reading the document notices a
  stopped `live API` job without opening `/health/`.
- `/api/v1/gate.json` publishes the check's `checkedAt` inside `fixture` beside
  the verdict and run, so a monitor can age a lagging recording. It is optional
  in the schema, so a payload built before the field existed still validates.
- `/health/` shows how old the recorded API check is, and a banner once it is
  older than the nightly cadence, so a `live API` job that stopped recording is
  visible on the page instead of only in an Actions log.
- `pnpm check:live` fails a recorded `/api/v1/api-check.json` older than 26
  hours: the schema proves a check happened, not that the recorder is still
  writing. The window is shared with `/health/` through the smoke package.
- `/api/v1/api-check.json` publishes what the `live API` job recorded — the
  outcome, endpoint count, problems, the recorded fixture verdict and the
  blocker issue — under `api-check.schema.json`, and `pnpm check:live` validates
  the deployed body. An edition with no recorded check publishes an `error`
  body instead, because a static build cannot choose a status code and the
  schema describes a check that happened.
- An integration test replays a stale recording through a copied dataset:
  `gate.json` keeps the verdict and drops the workflow state, `api-check.json`
  publishes the blocked refresh and its issue, and `/llms.txt` says the refresh
  is blocked instead of promising a pull request to merge.
- `api-check.json` has a schema, and `pnpm validate` checks it: a malformed
  record fails the deploy instead of letting `/health/` render an unknown
  fixture state.
- `/health/` links the exact `ci: …` issue a blocked refresh filed or
  commented on, recorded as `fixture.issue`; the issue search remains the
  fallback for a record written before the number was kept.
- `/health/` names a blocked refresh for what it is: the page links the `ci: …`
  issue instead of claiming a refresh pull request is open, and `/llms.txt` no
  longer says to merge one. The header smoke badge carries the recorded
  fixture's lag in its tooltip on every page.
- `/api/v1/gate.json` publishes the recorded fixture's state and run beside the
  gate numbers, so a monitor reads the lag without loading `/health/`. It is
  null in an edition with no recorded API check, and optional in the schema so
  a payload built before the field existed still validates.
- `/health/` names the recorded fixture's state — current, one batch behind or
  more than one batch behind — from the last scheduled API check, so a stale
  recording is visible without opening an Actions log.
- `/llms.txt` names the recorded gate fixture's state and the run it was
  recorded at, and says when `/api/v1/controls.json` may list a newer run than
  the gate counts, so an agent reading the document does not take a lagging
  recording for a current one.
- A blocked fixture refresh owns one `ci: …` issue: when the workflow token may
  not open the pull request, the job names the Actions setting to enable and
  closes the issue on the next run that opens it, or finds nothing to refresh.
- The `live API` job proposes the recorded fixture refresh as a pull request:
  it rebuilds `fixtures/live/controls.json` from the data branch, force-pushes
  one `automation/api-fixture` branch and reuses a single open pull request, so
  the refresh never needs a bypass on `main`. `docs/runbooks/verify.md` names the
  two settings it needs and the exact bypass a direct push would require.
- A fixture one batch behind now prints a `note` instead of a warning: every
  nightly batch moves `lastRun`, so only a fixture two or more batches behind —
  or one whose recorded day no longer matches the deployed answer — warns.
- A publish-gate reminder: `pnpm smoke:gate` reports the clean-day count, and
  `--notify` opens one issue when the fourteen-day gate is met, with the
  `publish=true` dispatch to run. The publish job closes it after committing,
  so the notification is neither missed nor left behind.
- `pnpm check` prints a `Probed` column beside each package, naming the subpath
  the sandbox imported (`root` for a root pass) so the CLI report matches the
  site. Index rows carry `smokeAt` so the two can be told apart after a publish.
- The home page and the health page count down the clean days still needed for
  the publish gate, instead of only saying whether it is met.
- `index.json` is now schema-validated: a new `index-row.schema.json` checks
  every row, including `smokeTarget` and `smokeAt`, and `pnpm validate` reports
  the failing row by position. `meta.json` and `solid.json` gain their own
  schemas, so every published dataset file is checked.
- The site header carries a smoke-gate badge (`Smoke gate 0/14`) linking to the
  health page, with the remaining clean days in its tooltip; waiting and met
  states are styled differently.
- The control log is schema-validated: each line must be a smoke result or an
  archived `control-summary`, and `pnpm validate` reports the failing line.
- Verify validates the checked-out data branch on every scheduled run, so a
  malformed `index`, `meta`, `solid`, record, event or control-log file turns
  the audit job red before the next publish.
- `pnpm smoke:gate --json` prints the streak, required days, remaining days and
  readiness for a monitor; with `--notify` it adds the issue outcome.
- The health page reports build-time dataset consistency (record/index/meta and
  control-day agreement) alongside the deploy's recorded full schema validation.
- `pnpm validate --json` prints a machine-readable `{ ok, checkedAt, targets,
  problems }` summary, and the deploy writes it into the dataset checkout so the
  health page can show when and over what the edition passed.
- `/api/v1/gate.json` exposes the publish-gate streak, required and remaining
  days, readiness and last control run as JSON.
- `/api/v1/validation.json` publishes the deploy's recorded schema validation,
  with an explicit `recorded: false` shape when a build has no summary.
- `/llms.txt` is generated at build and now states the publish-gate streak,
  remaining days, last control run and recorded schema validation, linking
  `gate.json` and `validation.json`.
- The health page draws the last fourteen control days as a clean/failed
  timeline instead of a plain list, with a legend and a full date/state/run-count
  label on each cell.
- `validation.json` names the validated dataset (`data`) instead of exposing the
  runner's checkout path, and the footer links `llms.txt` for assistants.
- Failed control days on `/health/` expand to the individual control failures,
  grouped by control id and counted on the timeline cell, the validation line
  names the validated dataset, and a test fails when the README JSON API table
  drifts from the endpoints on disk.
- `gate.schema.json` and `validation.schema.json` define the two publish-gate
  JSON responses, tests validate the generated endpoint bodies against them
  (including a gate with no runs), and the README API table links both schemas.
- `pnpm smoke:fixture` regenerates `fixtures/live/controls.json` from the
  control log with the same `controlsResponse` builder `/api/v1/controls.json`
  serves, so the recorded answer cannot differ from the served one. It stays a
  PR rather than a workflow commit: `main` requires a pull request and two
  green checks, and a workflow token push is rejected.
- The site header's smoke badge carries the deployed API check in its tooltip
  (`API check passed <time>`), so a drift is visible from any page instead of
  only `/health/`.
- ADR 0006 records why `$schema` points at the raw schema files rather than the
  `$id` domain: `solid-ground.dev` does not resolve, so the canonical URL would
  be a dead link. It also names the one-line switch for when it does.
- `/health/` reports the last deployed API check: pass or fail, when it ran,
  how many endpoints answered and the problems behind a failure. The Verify
  `live API` job records the result as `api-check.json` on the `data` branch,
  so the page needs no request-time work and a broken endpoint is visible
  without opening an Actions log.
- The Verify workflow now checks the deployed JSON on every scheduled run:
  `pnpm check:live` validates each endpoint, and a failure opens one issue
  (`pnpm api:issue --stale`) that closes on the next clean run. The control
  matrix keeps running whether or not the API check passes.
- `pnpm check:live --strict` also fails when `fixtures/live/controls.json` is
  older than the deployed `lastRun`, and a scheduled run that finds it behind
  prints the refresh command as a warning instead of failing every night.
  `docs/runbooks/verify.md` documents the refresh step.
- `pnpm check:live` fetches the published JSON endpoints and validates every
  body against its schema, including the `$schema` each one names. It needs
  network access, so it stays out of `pnpm test`; a recorded deployed
  `controls.json` in `fixtures/live/` covers the same shape offline.
- `/health/` links `controls.json` from the smoke section and the
  machine-readable footer, so the grouped failure reasons are one click from a
  page before anyone reaches for `curl`.
- `smoke:status --json --last <n>` is tested to return only the newest `n`
  days, with the unlimited report as the control.
- `/api/v1/gate.json`, `/api/v1/validation.json` and the new `/api/v1/controls.json`
  carry a `$schema` field naming their JSON Schema, so a consumer can validate a
  response without hard-coding the repository path.
- `/api/v1/controls.json` publishes the control-day audit trail: the streak and
  remaining days, plus one entry per day with its run count, failure count and
  failures grouped by control id. `controls.schema.json` describes it.
- `pnpm smoke:status --strict` becomes a usable CI gate: two new tests pin that
  it exits 1 when the newest control day is not clean and 0 when it is, so the
  command's exit code is now part of the contract.
- `pnpm smoke:status` renders the same grouped failure reasons as `/health/`,
  so the terminal no longer repeats a control id on every line. `--json` emits
  the same grouped report for monitors, and a test pins both formats.
- `llms.txt` links the gate and validation response schemas.
- A workflow test reads `verify.yml` and fails if the audit job stops calling
  `audit:issue`, loses `issues: write`, or the gate steps are unwired.
- Change events: `diffRecords` emits one event per new package, status change,
  Solid 2 version change or expired override, and collect appends them to
  `events.ndjson` on the `data` branch by diffing the edition already published
  there. Events older than twelve months are compacted into monthly summaries.
- `diffMeta` adds dataset events from `meta.json`: a new Solid stable release, a
  move on the `next` line, a rules version change, and the anomaly hold
  appearing, changing or clearing.
- `events.ndjson` is schema-validated line by line, so a malformed event fails
  collect and deploy with its line number instead of disappearing at read time.
- Sandbox runner for the smoke matrix: `pnpm smoke:run` installs one package
  version against one Solid version in a throwaway directory with
  `--ignore-scripts`, pins a single `solid-js` copy through `pnpm.overrides`,
  and reports import, build and type results. Install failures stay `null` with
  the reason attached, never `false`.
- The known-good and known-bad control fixtures run in every batch. If either
  answers wrongly, `smoke:report` discards the whole batch and writes no
  results. Collect's publish step now
  preserves the verify matrix's `smoke/` directory when it replaces the data
  branch.
- `verify.yml` plans a batch from the published edition, runs one cell per job
  with Harden-Runner in `audit` mode, then validates the artifacts and the
  controls. Phase 0 has no publish job, so a run cannot change a record yet.
- Package pages render the folded smoke evidence once a pass is published:
  import, build and types verdicts, when the cell finished, and the subpath it
  probed (`smokeTarget` on the record). A page whose record has no sandbox
  result shows nothing new rather than a wall of "not run".
- The home table gains a "Probed" column and `index.json` rows carry
  `smokeTarget`, so the API index and the table agree on which subpath a pass
  imported.
- The audit job's issue lifecycle lives in `audit:issue` with tests for create,
  comment and close, so the stale branch is exercised without touching GitHub.
- The control log keeps 180 days of raw verdicts and archives older results as
  one summary per month. Verify compacts after every append, and `smoke:status`
  reports archived months beside the live days.
- A dedicated verify job checks the generated blocked-package audit against the
  published edition, opens or updates an issue when it drifts, and stays red
  until the note matches again. It is independent of the matrix, so a stale note
  cannot stop control runs.
- A third control fixture has no root export and only a `./widget` entry. It
  must pass all three steps with `target: "@solid-ground/control-subpath/widget"`,
  so a regression in the subpath probe discards the batch instead of quietly
  testing the wrong specifier.
- `smoke:publish` refuses a real publish until the control log holds fourteen
  clean days, enforcing the phase-0 gate in code. `--skip-audit` covers a
  maintainer bootstrap; CI never uses it.
- The blocked-package audit is generated from the dataset by
  `pnpm audit:blocked`, with `--check` for staleness. Verify runs the check
  against the published edition and marks the step red without stopping the
  control runs.
- The sandbox runner probes a package's first real subpath when its root is not
  exported, and records it in a new `target` field. `@kobalte/core@2.0.0-alpha.5`
  exports only directory-shaped subpaths, so the root probe failed on packaging;
  `@kobalte/core/accordion` imports, builds and typechecks against `2.0.4`.
- An environmental failure never withdraws a pass: `foldSmoke` ignores a fresh
  result whose `error` is set, because a registry 429 or install timeout says
  nothing about the package.
- `verify.yml` writes each batch's control verdicts and the fourteen-day audit
  trail to the run's step summary, so a failing control day is visible without
  downloading an artifact.
- `smoke:publish` folds a batch the report step trusted into the published
  edition: it updates the record's `smoke`, `smokeAt`, `verified` and
  `confidence`, the matching `index.json` rows and `meta.lastSuccessfulVerify`.
  It re-checks the controls and refuses a malformed result before writing
  anything, and `verify.yml` exposes it only behind a manual input, so a
  scheduled run still cannot change a record.
- The verify matrix keeps an append-only control log at `smoke/controls.jsonl`
  on the `data` branch. `smoke:report` writes the batch's control verdicts even
  when it discards the batch, a `history` job records them on every run, and
  `smoke:status` reports the clean-day streak against the two-week audit gate.
  The health page shows the same history, which outlives the seven-day CI
  artifact.
- Package records carry `smokeAt`, the instant the folded smoke pass finished,
  so a pass ages out of the policy window while Solid stands still instead of
  keeping `verified` alive indefinitely. Editions published before the field
  existed keep their verification until Solid moves.
- Sandboxed smoke matrix, first slice: `smoke-result.schema.json`, and a pure
  `@solid-ground/smoke` package that plans a batch of cells and folds results
  into records. Environmental failures stay `null` and never read as a verdict.
  The sandbox runner itself is not wired up yet.
- `/changes/` lists every event newest first with filters by transition and
  category, `/feed.xml` is an Atom feed of the same events, and
  `/api/v1/events.json` exposes them as JSON.
- Freshness watchdog: an hourly check of `meta.json` that opens, updates and
  closes a `pipeline-stale` issue, with a recovery runbook.
- An optional `FIXTURE_REFRESH_TOKEN` secret lets the `live API` job push and
  open the fixture refresh pull request when the repository cannot grant a
  workflow that permission; without the secret the step uses `github.token` as
  before.
- Scanner accuracy harness: 25 pinned packages compared against an independent
  detector, with hand adjudication of every disagreement and the result
  published in METHODOLOGY.

### Changed

- The README and wiki headers use a new generated banner with a SolidJS 2
  signal graph, six evidence-level nodes and layered ground, plus a linked npm
  logo for `@solid-ground/cli`. The README drops the decorative constellation,
  and the wiki adds live changelog, roadmap and data pages whose flow diagrams
  are Mermaid.
- `fixtures/dataset` is refreshed to the 128-record published edition, so the
  site build, link check and accessibility check in CI now run against the data
  the deploy serves. `events.ndjson` stays the curated seven-kind fixture the
  events test needs; the drift check compares records, statuses, `verified`
  flags and counts, not events.

### Fixed

- Collect keeps a fresh smoke pass and `meta.lastSuccessfulVerify` from the
  previously published edition instead of rebuilding every record with empty
  smoke fields. A nightly collect no longer clears `verified` or loses a folded
  smoke batch, which also keeps `fixtures/dataset` and the blocked audit from
  drifting the next morning.
- The publish-gate reminder is one-time: `pnpm smoke:gate --notify --meta`
  leaves the reminder closed once `meta.lastSuccessfulVerify` records a
  published batch, so a nightly Verify run does not reopen the same gate issue
  after the first publish.
- The outbound link check prints the total URL count and a progress line every
  ten links, so a scheduled run that takes about 15 minutes no longer sits
  silent in the Actions log.
- The automatic fixture refresh can open its pull request: the repository's
  Actions setting now allows workflows to create pull requests, so a nightly
  refresh no longer files the `ci:` blocker while the fixture lags. The
  runbook's Option A steps remain for restoring the setting if it is off.
- The blocked-package audit and the recorded live controls fixture follow the
  published edition after the second folded smoke batch: the audit picks up
  `lucide-solid` `1.92.0`, and `fixtures/live/controls.json` is rebuilt from the
  20-day control log (19 clean in a row, last run 2026-12-16T12:44:21.093Z), so
  `pnpm audit:blocked --check` and `pnpm check:live --strict` pass against `data`
  again (issues #219, #221).
- The site header keeps the brand, gate badge, navigation and theme toggle on
  one centered row at desktop widths: tightened spacing keeps the navigation
  from wrapping away from the brand, and below 1120 px the navigation wraps
  onto its own full-width row aligned with the brand instead of hanging right.
- The outbound link check job gets a 30-minute budget instead of 15: the
  one-request-per-second loop with npm's bot-protection fallback takes about
  13–15 minutes for roughly 200 links, so a slow host could hit the old limit
  before reporting.
- The fixture edition is refreshed after the first folded Verify smoke batch:
  eight `ready` records and their index rows move to `verified`, `meta.json`
  records the verify run, and `fixtures/live/controls.json` is rebuilt from the
  data branch's 19-day control log (18 clean in a row). The ROADMAP publish-gate
  status now records the folded batch.
- The weekly repository audit now compares its report with
  `site/src/lib/known-missing.json` before touching the tracking issue: it
  opens or updates the issue only for a newly missing repository, leaves it
  untouched when a stored entry resolves again, and closes it once the
  allowlist matches (issue #195).
- The December maintainer outreach drafts and tracking table are refreshed to
  the 2026-12-14 edition: `@suid/material` is dropped now that it is
  `unmaintained`, and the remaining three drafts carry the current stable
  versions (`@tanstack/solid-virtual` 3.14.0, `@solidjs/start` 2.2.5).
- The ecosystem catalog accepts an optional `link` override for rows whose
  page URL has rotted, while `url` remains the sync key. Eight dead outbound
  links on `/ecosystem/` now point at working destinations: current TanStack
  docs for the three Solid adapters, the moved `@solidjs/element` path, and
  npm package pages for repositories that were deleted (issue #185).
- The full 128-package directory moved from the landing page to the
  `/packages/` page, which now carries the search, status and category filters
  over its category cards; the landing page keeps the overview, stats,
  blockers and a link to the directory. The landing document falls from
  105 KB / 2,894 DOM elements to 24 KB / 289 elements and `/packages/` stays at
  751 elements, so the live Lighthouse landing run clears its 0.90 floor
  instead of flipping around 0.81–0.88 (issue #170).
- `fixtures/live/controls.json` is refreshed from the `data` branch control log
  (18 days, 17 clean in a row, last run 2026-12-14T20:42:17.797Z), so the
  recorded deployed-API answer matches what `/api/v1/controls.json` serves and
  `pnpm check:live --strict` passes again.
- The fixture dataset and the blocked-package audit follow the published
  edition's move of `@suid/material` to `unmaintained` (its last stable
  release crossed the 18-month window on 2026-12-14): the record, its index
  row, `meta.json` and `solid.json` are refreshed to 17 blocked / 54
  unmaintained, and `pnpm fixtures:drift --check` and `pnpm audit:blocked
  --check` pass against the `data` branch again.
- The release runbook and ADR 0007 catch up with the registry: the first
  publish went out through `npm stage publish` because the token is stage-only,
  approval needs maintainer 2FA, and a local staged release carries no
  provenance.
- The README, `SUPPORT.md`, the design doc and the CLI's own README describe
  `@solid-ground/cli` as published and give the scoped install command, instead
  of telling a reader the release is planned while the package already answers
  `npm view`.
- `pnpm validate registry` now validates `registry/packages/*.yml` when handed
  the registry directory. It previously looked for a nested `registry/registry`
  and validated nothing, so attestation host and handle rules could not run in
  the main gate.
- `/api/v1/gate.json` publishes only the recorded fixture's status and run. The
  refresh outcome and blocker issue stay in `api-check.json`, so the gate
  payload matches `gate.schema.json`, which forbids extra properties.
- The `live API` job fails once the recorded fixture is more than one batch
  behind, after it has recorded the verdict, instead of only warning: a
  recording that far behind no longer describes the deployed answer.
- The blocked-refresh issue comments only when the fixture state changes, not on
  every scheduled run; the body names the lag, so a fall from one batch behind
  to more than one still comments.
- The recorded-answer test derives the control streak and `lastRun` from the
  recorded days instead of pinning them, so the scheduled fixture refresh pull
  request can pass CI; the old pin made every refresh fail the suite.
- `/health/` pairs the fixture verdict with the commit's own `lastRun`: the
  refresh step rewrote the working-tree fixture before the record step read it,
  so a stale status carried the fresh timestamp.
- The deployed site is built from the `data` branch rather than the committed
  fixtures. If that branch cannot be read the deploy falls back to the fixtures
  with a warning instead of failing, and a successful collect dispatches a
  redeploy so new data appears without waiting for the next push to `main`.
- The scanner no longer loses every finding in a file the lexer rejects: shipped
  JSX with nested tags falls back to a conservative text read.
- CJS builds are scanned: `require("solid-js/web")` is reported as a removed
  subpath.
- Subpath exports, wildcard export patterns and a `main` without a leading `./`
  now resolve, so packages that publish only subpaths are no longer scanned as
  empty and called clean.
- Findings in `.d.ts` files are type-level, never runtime breaks.

### Planned

- Static scanner against the real Solid 2 export surface (`removed-subpath`,
  `missing-export`, `type-ownership`, `jsx-removed-syntax`).
- Hourly Solid sentinel and rules-drift review.
- Sandboxed import/build/types verification matrix and a `next` canary channel.

## [0.1.1] - 2026-12-14

### Fixed

- `solid-ground check` reports an unreadable or unrecognised input as a usage
  error: it prints `solid-ground: …` and the usage line to stderr and exits `2`,
  instead of letting the throw escape as a Node stack trace with exit `1` — the
  code that means a dependency blocks the upgrade. A bad path, a filename the
  parser does not know and a malformed `package.json` all take that path now,
  and a test runs the real bin to pin the exit code and the absence of a stack
  trace.

## [0.1.0] - 2026-11-25

### Added

- Repository foundations: MIT code licence, CC BY 4.0 data licence, governance,
  Code of Conduct, security policy, support guide, issue forms and PR template.
- Shared domain types, JSON Schemas and an Ajv validator for registry entries and
  published records.
- Pure status engine with seven statuses, six evidence levels, neutral
  human-readable reasons and golden-fixture tests.
- npm collector with provenance-ready normalisation, retained-version selection,
  repository URL canonicalisation and a dataset builder.
- 15 curated packages across 9 categories, plus versioned status, discovery and
  removed-API rules.
- `solid-ground check` CLI that reports the dependency set blocking a Solid 2
  upgrade and exits non-zero when blockers exist.
- Astro dashboard with status overview, filterable package table, package pages,
  methodology, health page and static `/api/v1` JSON.
- CI (typecheck, tests, schema validation, site build), CodeQL, dependency
  review, OpenSSF Scorecard, Dependabot and a GitHub Pages deploy workflow.
