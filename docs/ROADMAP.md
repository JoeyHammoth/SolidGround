# Roadmap

Milestones mirror the design document. The project board is the live view; this
file is the stable summary. The status column reflects what is on `main`, not
what is planned.

| Milestone | Scope | Exit criteria | Status |
|---|---|---|---|
| **M0 Foundations** | Governance, licences, CI, security settings, spikes | CI green, security features on, ADRs recorded | ✅ done |
| **M1 Collector + engine** | Registry schema, npm collector, provenance, pure engine, dataset | 14 curated packages with `D`/`S` verdicts, engine tests green | ✅ v0.1 |
| **M2 Site MVP** | Astro dashboard, package pages, methodology, API JSON, Pages deploy | Live site, working links, data-age banner, accessible | ✅ live; axe in CI (contrast excluded) |
| **M3 Static scan + badges + sentinel** | Export-surface builder, tarball scanner, Shields endpoints, hourly sentinel | Scanner meets the hand-verified ground truth; sentinel triggers rerun | 🟡 scanner, badges, sentinel, rules drift live; ground-truth measurement open |
| **M4 Smoke verification + canary** | Sandboxed import/build/types matrix, `next` canary, stale downgrades | Isolation reviewed; `verified` flag live | 🚧 matrix and gate live; `next` canary left |
| **M5 Check my app + CLI** | Lockfile parsers, browser tool, `npx solid-ground check` | npm/pnpm/yarn lockfiles parse; blockers match the dataset | ✅ CLI: npm, pnpm and Yarn lockfiles; browser tool still reads package.json |
| **M6 Community + push model** | Attestation flow, reusable Action, needs-help view | 3 maintainers have attested or corrected entries | ⬜ |
| **M7 Sustain** | Quarterly rules review, dependency hygiene, succession | Second maintainer onboarded; runbook exercised | ⬜ owner: #10 |

## Status snapshot (2026-12-06)

- Published edition: 14 tracked packages — 9 `ready`, 1 `prerelease`, 4
  `blocked` — checked against Solid `2.0.4`; `@astrojs/solid-js` 8.0.0 moved to
  `ready` in the 2026-12-05 edition.
- Publish gate: 9 of 14 clean control days after the 2026-12-06 run, so five
  remain. `publish` stays off until 14; the design's `--skip-audit` bootstrap
  exists but CI never passes it. The only recurring red is the fixture-lag
  step, which #105 records until the repository permission changes.
- Owner-only blockers: the fixture refresh cannot open its pull request until
  the Actions PR permission is on or `FIXTURE_REFRESH_TOKEN` is set (#105), and
  the second maintainer search is open (#10).
- The deployed API check now separates schema drift from a stale recorder, so an
  old recording is not filed as a contract change.

## Good next tasks

- Canary workflow: run the smoke matrix against `solid-js@next` on its own
  channel.
- Ground truth: publish scanner precision/recall against the hand-verified
  blocked set, the remaining M3 exit criterion.
- Browser tool: accept lockfiles in `/check/`, matching the CLI.
- M6: attestation intake, the reusable Action, and the needs-help view.

Issues labelled [`good first issue`](https://github.com/JoeyHammoth/SolidGround/labels/good%20first%20issue)
are scoped for newcomers.
