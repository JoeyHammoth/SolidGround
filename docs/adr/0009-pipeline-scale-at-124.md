# ADR 0009: Pipeline scale at 124 tracked packages

- **Status:** accepted
- **Date:** 2026-12-12

## Context

The coverage plan ([2026-12-ecosystem-coverage](../plans/2026-12-ecosystem-coverage.md))
added the last candidate from the official Solid ecosystem page, taking the
registry from 50 to 124 packages. Two decisions were deferred until the numbers
existed: whether Collect needs sharding (Task 9) and whether the API total
budget needs to change (Task 10). Both were taken at the gate the plan set —
100 tracked packages for the budget, 125 for sharding — and both were measured
with the commands CI runs, not estimated.

## Measurements

One `pnpm dataset --out … --scan` run per size, on the same machine:

| Tracked packages | Collect wall clock | Built pages | API endpoints | API total (gzip) | Largest endpoint |
|---:|---:|---:|---:|---:|---:|
| 14 | — | 22 | 23 | 16.4 KiB | — |
| 50 | 23.5 s | 58 | 59 | 46.2 KiB | 1.7 KiB |
| 124 | 49.3 s | 133 | 133 | 105.3 KiB | 2.3 KiB |

`pnpm validate` passed on the 124-record dataset. Landing JS is 0.0 KiB and CSS
8.9 KiB at both sizes, so the page-side budgets are unaffected.

## Decision

- **Collect does not shard.** 49.3 s against a 30-minute timeout is 2.7% of the
  budget; adding a matrix split would multiply job startup cost for no gain.
  Revisit only if a measured run exceeds 20 minutes, or if the timeout is
  lowered.
- **The API total budget stays 150 KiB gzip and the per-endpoint ceiling stays
  25 KiB.** The plan's trigger for re-basing to 256 KiB was "exceeds 120 KiB";
  the measured 105.3 KiB is below it. The largest endpoint (2.3 KiB) is 61% of
  its own ceiling.
- **The smoke batch grows instead of sharding.** 20 cells a night covers 124
  plannable packages in about 7 nights, ordered never-tested first (ADR-adjacent
  change in the same release, [verify runbook](../runbooks/verify.md)).

## Consequences

- At the current ~0.85 KiB per record, 150 KiB is reached around 175 records.
  The budget is a headroom check, not a target, so the next re-base should
  happen at a measured 120 KiB — roughly 140 records — not when the build fails.
- A single record that grows (2.3 KiB today, up from 1.7 KiB at 50) is the
  realistic risk to the total, not the record count. The per-endpoint ceiling
  catches that earlier than the total does.
- If npm starts rate-limiting above ~250 packages, the sharding work in Task 9
  becomes a throughput decision rather than a timeout one; the `--shard` input
  already exists on both `planBatch` and the smoke planner.

## Update (2026-12-13)

Four npm-only TanStack adapters (`@tanstack/solid-router`, `solid-start`,
`solid-form`, `solid-db`) and a fresh collect brought the registry to 128. The
limits were re-measured rather than projected: collect took **52.3 s** with
`--scan` and the built API **108.1 KiB gzip** over 137 endpoints, largest
2.3 KiB. Both remain inside the same budgets, so this decision is unchanged;
the numbers only move the 120 KiB re-base trigger to roughly 145 records.
