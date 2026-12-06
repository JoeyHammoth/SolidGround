# Canary

The canary is the early-warning channel for Solid itself: the smoke matrix run
against `solid-js@next` instead of the stable version. It is advisory. It writes
`smoke/canary.json` on the data branch and nothing else, so it can never change
a package status, a `verified` flag, or the publish gate.

## What runs

`.github/workflows/canary.yml` runs daily at 05:40 UTC and on dispatch.

1. **plan** reads `data/meta.json` and plans only `channel: "next"` cells,
   capped by `max-cells` (20 by default). Controls are skipped: the stable
   Verify workflow owns the audit. An optional `shard` input (`<index>/<count>`)
   splits the plan by a stable hash of the package name for a parallel dispatch;
   empty runs the whole plan.
2. **smoke** runs one cell per job through the same sandboxed runner, with
   Harden-Runner in **block** mode and a read-only token. The allowlist is the
   one `harden-egress-trial.yml` exercises against a real install and artifact
   upload; a denied endpoint fails the cell instead of being recorded and
   ignored. Canary is advisory, so that failure cannot break a control day.
3. **report** validates every artifact and writes `smoke/results.ndjson`. A
   corrupt artifact fails here, so it never reaches the channel.
4. **publish** merges the batch into `data/smoke/canary.json` (newest result per
   package wins, previous results are kept), validates the dataset, commits, and
   dispatches `deploy.yml`.

## Reading it

`/api/v1/canary.json` is described by
[`canary.schema.json`](../../packages/schema/schemas/canary.schema.json). The
body is always valid: before the first run, or while Solid publishes no `next`
tag, `results` is empty and `generatedAt` is null. `/health/` shows the pass
count and the timestamp, and each package page shows that package's cell.

A result is advisory but not immortal. `/health/` marks a channel whose
`generatedAt` is older than 48 hours as stale, and a package page marks a cell
whose `at` is that old. The channel keeps the previous result when a package
produces no artifact, so a stale cell is the normal signature of a stopped
workflow or a package that dropped out of the plan — never evidence that the
prerelease still passes.

## When it fails

- A red **smoke** job is a package failing the prerelease, not a site outage.
  Look at the job's artifact for the failing step; the channel records the
  result when the batch reports.
- A red **plan** job usually means the `data` branch has no `meta.json`. A
  `next` tag that is null, not newer than stable, or unparseable plans no cells;
  that case still succeeds with `count=0`, and publish is skipped. npm keeps a
  stale prerelease on `next` after a stable release, which is why the guard
  compares versions instead of trusting the tag.
- A red **publish** job means the channel or the dataset did not validate;
  nothing was committed. Re-run after fixing the result file.
- The canary never blocks a deploy. If it is noisy, disable the workflow rather
  than changing the dataset.
