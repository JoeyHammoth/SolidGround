# Verify runbook

The `Verify` workflow runs the sandboxed import/build/types matrix, records the
control verdicts and — only on a manual dispatch with `publish: true` — folds a
batch into the `data` branch. Schedule: nightly at 04:10 UTC, after `collect`.

## Egress policy

Harden-Runner runs in **block** mode in this workflow and in Canary. A blocked
endpoint fails the cell and can discard a control day, so the allowlist is not
the place to guess: `harden-egress-trial.yml` runs both a consumer install and a
full `@solidjs/meta` cell — install, Vite build and type check — plus an
artifact upload under the same list whenever that file or the fixture changes.
A missing domain shows up there, not on a scheduled control run.

The allowed domains are the npm registry (`registry.npmjs.org:443`), the GitHub
hosts the checkout and artifact steps use (`github.com`, `api.github.com`,
`codeload.github.com`, `objects.githubusercontent.com`,
`raw.githubusercontent.com`, `*.actions.githubusercontent.com`,
`*.blob.core.windows.net`) and `nodejs.org:443`. If a dependency starts
fetching elsewhere, add it to the trial first, confirm the trial job is green,
then copy the list to `verify.yml` and `canary.yml`. A denied endpoint is in the
job log; it is never recorded as a package failure.

## Fixture drift

The site builds from `fixtures/dataset` in CI and from the `data` branch in
production. A fixture that lags the published edition therefore makes CI green
against an answer nobody serves, so the daily `Fixture drift` workflow compares
the two and owns one issue:

```bash
git worktree add /tmp/solid-ground-data origin/data
pnpm fixtures:drift --fixtures fixtures/dataset --data /tmp/solid-ground-data --check
```

The comparison covers the per-package status and `verified` flag, records that
exist on only one side, and the `meta.counts` totals. `--check` exits non-zero
on a difference; `--json` prints the whole comparison. The workflow checks out
`data`, runs the command with `--issue`, and goes red only when the drift state
is new to the issue (`created` or `commented`), so a known lag does not fail the
night. The issue closes when the two editions agree again. Refreshing a record
is the same procedure as the fixture refresh above: copy the published record,
its index row, and `meta.json`/`solid.json` when the counts move.

## Rotation order

A scheduled run passes no `packages` input, so the plan covers the whole
dataset and stops at `max-cells` (20 by default). The planner visits records in
this order, so a truncated batch is the least recently covered packages rather
than an alphabetical prefix:

1. never tested (no published smoke result at all),
2. then the longest wait since the newest result for that package,
3. then the highest `downloadsWeekly`, with an unknown figure last,
4. then the name, so the order is stable between runs.

Fresh cells are still skipped (`staleAfterDays`, 7 by default), so the tail of
the rotation is what fills a short batch. A dispatch with `packages` set keeps
the old behaviour: only those names are planned.

## Sharding a large plan

One plan never exceeds GitHub's 256-job limit, and a batch is 20 cells by
default. When the tracked set is larger than one batch should cover, dispatch the
workflow once per shard with `shard: 0/4`, `1/4`, `2/4`, `3/4` (and a matching
`max-cells`, for example `256`). Packages are assigned by a stable hash of the
name, so each package stays in the same slice across dispatches and the slices
together cover the plan once. A shard run is a normal batch: it runs the
controls, records them, and can be published when the gate allows it.

## Before publishing

The gate is fourteen consecutive clean control days. Read it with:

```bash
pnpm smoke:status --file data/smoke/controls.jsonl
pnpm smoke:gate --file data/smoke/controls.jsonl --json
```

`--skip-audit` exists for a maintainer bootstrap and is never passed by CI.

## Check the deployed API

`pnpm check:live` fetches every published JSON endpoint and validates the body
against its schema, including the `$schema` each response names. It needs
network access, so it is not part of `pnpm test`.

A recorded `/api/v1/api-check.json` that validates but is older than 26 hours
fails the same check: the schema proves a check happened, not that the job is
still writing, so a stopped recorder is visible from outside. `/health/` shows
the record's age and a banner once it passes that window. `/llms.txt` names the
age too, and `/api/v1/gate.json` publishes it as `fixture.checkedAt` beside the
verdict, so a monitor can age the lagging recording without fetching the full
record. The check also compares that timestamp with the one
`/api/v1/api-check.json` owns: both are static files from the same build, so a
deploy that serves them out of step fails instead of letting the gate's verdict
look newer than the check behind it.

The scheduled `Live API` workflow (`live-api.yml`, 05:10 UTC) runs it and keeps
two issues, because a stale recorded check is not a schema problem: drift in a
published document opens
`api: the deployed JSON no longer matches its schemas`, while a record older
than the window opens `api: the recorded deployed-API check is stale`. Each
closes on the next run that clears its own condition, and the recorder issue
goes red only when its state is new to the issue, so one late scheduled run
does not fail the night. It is a separate workflow so a stale recording is red
on its own run instead of on the smoke matrix's. It writes
`api-check.json` to the `data` branch and redeploys, which is what the
"Deployed API" line on `/health/` reads; a failing check is recorded there too,
so the page never hides a bad result behind the issue.

## Refresh the recorded API fixture

`fixtures/live/controls.json` is a captured answer from the deployed
`/api/v1/controls.json`, kept so the offline suite validates the shape a
consumer actually receives. Regenerate it from the control log, which is what
the deploy builds the endpoint from:

```bash
git fetch origin data
git show origin/data:smoke/controls.jsonl > /tmp/controls.jsonl
pnpm smoke:fixture --file /tmp/controls.jsonl
pnpm check:live --strict   # fails while the fixture is behind
```

`smoke:fixture` shares its builder with the endpoint, so the file matches what
is served rather than a screenshot of it.

### The scheduled refresh

`main` requires a pull request, so the `Live API` workflow proposes the refresh
instead of pushing it. When the deployed answer is newer than the recording, it
rebuilds the fixture from `data/smoke/controls.jsonl`, force-pushes the
`automation/api-fixture` branch and opens — or reuses — one pull request against
`main`. Every scheduled run rewrites that branch, so a single pull request
carries the newest answer; merge it whenever convenient.

A fixture one batch behind is the normal state between merges: the check prints
a `note` and the job keeps the pull request current without failing. Only a
fixture two or more batches behind, or one whose recorded day no longer matches
the deployed answer, prints a `warn`. `pnpm check:live --strict` fails on either,
which is how a maintainer asks whether the recording is current. The scheduled
job fails too once the recording is more than one batch behind: it records the
verdict first, then goes red, so the run is the nudge and the issue is the
durable record. The verdict is
recorded in `api-check.json`, and `/health/` shows it under **Deployed API**, so
a stale recording does not need an Actions log to be seen. The record also says
what that run did about the lag, so the page links the `ci: …` issue when the
refresh was blocked instead of promising a pull request that does not exist;
the header badge carries the same lag on every page.

## Enable the automatic refresh

This repository uses Option A: GitHub Actions is allowed to create pull
requests, so the scheduled job opens its refresh pull request. Use the steps
below to restore the setting if it is turned off.

The refresh step uses `github.token` unless `FIXTURE_REFRESH_TOKEN` is set. Pick
one path; the secret wins when both exist. Without either, the job still pushes
the `automation/api-fixture` branch, prints a warning and opens one `ci: …`
issue, which `/health/` links by number and which closes on the next run that
opens the pull request or finds nothing to refresh. The issue comments once per
fixture state, not once per run.

### Option A: repository setting (no secret)

1. Open **Settings → Actions → General**.
2. Under **Workflow permissions**, select **Read and write permissions**.
3. Tick **Allow GitHub Actions to create and approve pull requests**.
4. Save. If a `FIXTURE_REFRESH_TOKEN` secret exists, delete it so only one path
   is in use.

### Option B: fine-grained token

1. GitHub **Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token**.
2. **Resource owner**: the account or organisation that owns the repository.
   **Repository access**: Only select repositories → `SolidGround`.
3. **Permissions**: `Contents: Read and write`, `Pull requests: Read and write`,
   `Issues: Read and write`. Metadata is read-only and granted automatically.
4. **Expiration**: 90 days unless the account enforces another maximum. Note the
   date; the rotation step below depends on it.
5. Generate and copy the token once.
6. In the repository: **Settings → Secrets and variables → Actions → New
   repository secret**, name `FIXTURE_REFRESH_TOKEN`, paste the value, save.
7. The next `Live API` run reads the secret; no workflow change is needed.

### Rotating the token

Create the replacement with the same repository access and permissions first,
update the `FIXTURE_REFRESH_TOKEN` secret, then revoke the old token. No workflow
edit is needed because the secret is read at run time. Put a reminder a week
before expiry: once it lapses the step falls back to `github.token`, and a
blocked refresh reopens the `ci:` issue.

### Confirm it worked

Open a `Live API` run and read **Refresh the recorded API fixture**:

- `refresh=opened` — the pull request exists; find it with
  `gh pr list --head automation/api-fixture`.
- `refresh=current` — nothing lagged, so there was nothing to open.
- `refresh=blocked` plus a `ci:` issue — the token still cannot open it; the
  issue names the setting to enable.

`/health/` links the blocker issue by number, so this check does not depend on
opening the Actions log.

### The `Protect main` ruleset

The ruleset requires the `test` and `analyze` checks and enables _require extra
approval for unattributed changes_, so a bot commit needs one human approval. A
pull request created by a workflow token starts its checks in the
approval-required state: open the pull request and use **Approve workflows to
run**, then approve and merge as usual. The bot never merges.

### Bypassing the rule instead (not recommended)

The `Protect main` ruleset's bypass list holds only the repository admin role,
always. A direct push from the workflow needs a bypass actor, and the eligible
ones are roles, teams, GitHub Apps and Dependabot. The built-in `GITHUB_TOKEN`
is not among them, which is why the earlier attempt failed with `GH013`; the
workaround would be a GitHub App installed on the repository, its token added to
the bypass list, and the job pushing with
[`actions/create-github-app-token`](https://github.com/actions/create-github-app-token).
That grant is repository-wide — the app could push any file to `main`, not just
the fixture — so the pull request path is the narrower one.

## When a batch is discarded

`pnpm smoke:report` exits non-zero and writes the control log even when it does,
so the failed day is on record. The `history` job appends it to the `data`
branch and the deploy rebuilds `/health/` and `/api/v1/controls.json`. Read the
reasons with:

```bash
pnpm smoke:status --file data/smoke/controls.jsonl --last 1
```
