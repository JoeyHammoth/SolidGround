<!-- BANNER:START -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
    <img alt="Solid Ground banner: a reactive signal graph with a SolidJS 2 core and evidence nodes above layered ground, with the tagline Know what's solid before you upgrade." src=".github/assets/banner-light.svg" width="100%">
  </picture>
</p>
<p align="center">
  <a href="https://www.npmjs.com/package/@solid-ground/cli" title="View @solid-ground/cli on the npm registry"><img src=".github/assets/npm.svg" alt="npm: @solid-ground/cli" width="46" height="46"></a>
</p>
<!-- BANNER:END -->

<h1 align="center">Solid Ground</h1>

<p align="center"><strong>Know what's solid before you upgrade.</strong><br>
An open, evidence-based readiness tracker for the <strong>SolidJS 2</strong> ecosystem.</p>

<!-- BADGES:START -->
<p align="center">
  <a href="https://github.com/JoeyHammoth/SolidGround/actions/workflows/ci.yml"><img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/JoeyHammoth/SolidGround/ci.yml?branch=main&style=flat-square&labelColor=070b16&label=CI"></a>
  <a href="LICENSE"><img alt="Code licence: MIT" src="https://img.shields.io/github/license/JoeyHammoth/SolidGround?style=flat-square&labelColor=070b16"></a>
  <a href="LICENSE-DATA"><img alt="Data licence: CC BY 4.0" src="https://img.shields.io/badge/data-CC%20BY%204.0-2dd4bf?style=flat-square&labelColor=070b16"></a>
  <a href="https://joeyhammoth.github.io/SolidGround/"><img alt="Documentation: online" src="https://img.shields.io/badge/docs-online-2dd4bf?style=flat-square&labelColor=070b16"></a>
  <a href="https://github.com/JoeyHammoth/SolidGround/labels/good%20first%20issue"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-818cf8?style=flat-square&labelColor=070b16"></a>
</p>
<!-- BADGES:END -->

**Solid 2 changed the reactive graph, moved rendering to `@solidjs/web` and
removed many 1.x APIs.** Every library, plugin and tool needs its own Solid 2
release — and application teams cannot upgrade until their dependencies do.
Solid Ground answers one question with dates and evidence instead of vibes:

> *Which Solid packages work with Solid 2, on which version, and how do we know?*

[Live tracker](https://joeyhammoth.github.io/SolidGround/) ·
[Live changes](https://joeyhammoth.github.io/SolidGround/changes/) ·
[Roadmap](docs/ROADMAP.md) ·
[Methodology](docs/METHODOLOGY.md) ·
[JSON API](https://joeyhammoth.github.io/SolidGround/api/v1/index.json) ·
[Wiki](https://github.com/JoeyHammoth/SolidGround/wiki) ·
[Discussions](https://github.com/JoeyHammoth/SolidGround/discussions)

## Why another compatibility list?

Peer ranges lie. A package can declare `solid-js: >=1.7`, accept Solid 2 by
accident, and still import `mergeProps` or `solid-js/web` at runtime. Existing
readiness tables are hand-built in downstream issues, undated, and duplicated.

| | Solid 1→2 codemods | Ad-hoc readiness tables | **Solid Ground** |
|---|---|---|---|
| Migrates **your source** | ✅ | — | — |
| Answers **your dependencies** | — | partly | ✅ |
| Structured, versioned data | — | — | ✅ |
| Shows evidence and timestamps | — | dated by hand | ✅ |
| Machine-readable API | — | — | ✅ |
| Badge for maintainers | — | — | ✅ |

It complements the official [migration guide](https://docs.solidjs.com/migration/from-solid-1)
and the existing codemods. It does not migrate code or rank quality.

## Statuses

| Status | Meaning |
|---|---|
| ✅ **Ready** | A stable release admits Solid 2 and the evidence policy is met. |
| 🧪 **Prerelease** | Only an alpha, beta, rc or `next` line supports Solid 2. |
| 🚧 **In progress** | No release yet, but upstream work is visible. |
| ⛔ **Blocked** | No support and no visible upstream work. |
| 🪦 **Unmaintained** | Deprecated, archived, or no release for 18 months. |
| ➖ **Framework-agnostic** | Does not depend on Solid APIs. |
| ❓ **Unknown** | Not enough evidence, with the reason stated. |

Every status shows its **evidence** (`D`eclared, `S`tatic, `B`uild, `T`ypes,
`A`ttested, `U`pstream CI), the exact Solid version tested and the last check
time. A stale `verified` result is downgraded to **declared**, not left green.

## How it works

```mermaid
flowchart LR
  registry[(registry + rules)] -->|collect npm and GitHub| collect[Collector]
  collect --> scan[Scanner: parse, never execute]
  scan --> verify[Verify: sandboxed smoke]
  verify -->|after the control gate| publish[Publisher]
  publish -->|commits| data[(data branch)]
  data --> site[Astro site on Pages]
  data --> api[JSON API and badges]
```

- **Facts are separate from judgements.** Rules can change and every status is
  recomputed without re-fetching.
- **Code is parsed, never executed** during scanning. Smoke tests run in
  ephemeral jobs with no secrets and an egress allowlist.
- **Git is the audit trail.** Every published data change is a commit.
- **Failures reduce freshness, not truth.** A failed fetch keeps the last good
  record and marks it stale.

Read [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) for the exact decision logic
and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the pipeline.

## Quick start

Requires Node.js **22.12+**; Corepack ships with Node.

```bash
git clone https://github.com/JoeyHammoth/SolidGround.git
cd SolidGround
corepack enable
pnpm install --frozen-lockfile --ignore-scripts
```

```bash
pnpm test          # offline: recorded fixtures stand in for npm
```

```bash
pnpm site:dev      # the tracker on http://localhost:4321
```

Build the static site and its JSON API with `pnpm site:build`, or collect live
evidence for the curated registry into `data/` with `pnpm dataset --out data`.
Collection sends polite, conditional requests to the npm registry; nothing is
published, and the dataset is written to disk for inspection.

## Check your app

```bash
pnpm check:app path/to/package.json      # or package-lock.json
pnpm check:app path/to/pnpm-lock.yaml    # or yarn.lock
```

It reads a manifest or a lockfile — npm lockfile v2/v3, pnpm, and both Yarn
classic and berry — without installing anything. It lists the dependencies that
block a Solid 2 upgrade, the first version that supports Solid 2, and an upgrade
order. A non-zero exit code means blockers exist, so it can gate CI. The
report's **Probed** column names the subpath the sandbox actually imported,
matching the site: `root` means the package root passed, and `—` means no
sandboxed pass is published.

The same parsers run in the browser at
[`/check/`](https://joeyhammoth.github.io/SolidGround/check/), where pasting or
choosing any of the four files never uploads it.

> [!IMPORTANT]
> The unscoped npm name `solid-ground` is already taken by an unrelated
> package, so `npx solid-ground` is **not** the install command. The scoped
> package is published as `@solid-ground/cli`:
>
> ```bash
> npx @solid-ground/cli check package.json
> ```
>
> `pnpm check:app package.json` still runs the same code from a clone. The name
> and release decisions are in [ADR 0007](docs/adr/0007-cli-package-scope.md).

## Smoke evidence

Sandboxed import, build and type results are folded into the dataset only after
the known-good, known-bad and subpath controls have answered correctly for
fourteen consecutive days. The site and the CLI report show the subpath the pass
actually exercised, so `verified` never implies more than was run.

Maintainers can read the audit trail with
`pnpm smoke:status --file data/smoke/controls.jsonl` and see how far the gate has
to go with `pnpm smoke:gate --file data/smoke/controls.jsonl`. Both accept
`--json`; the status report includes failures grouped by control id. The Verify
workflow opens one reminder issue when the gate is met and closes it after the
first publish batch.

The advisory canary runs the same matrix against `solid-js@next`. Each package
page shows its own `next` cell, and a channel or cell older than 48 hours is
marked stale so a stopped Canary workflow is visible instead of looking like a
pass. It never changes a status.

Maintainers can run their own suite against the stable and `next` lines with the
[reusable Solid 2 workflow, then cite the run in an attestation](docs/runbooks/maintainers.md).
Both are reviewed; an automated result is not trusted on its own.

## JSON API

The site publishes static, versioned JSON. Nothing is generated per request:

| File | Contents |
|---|---|
| `/api/v1/index.json` | One compact row per tracked package |
| `/api/v1/packages/<name>.json` | Full record; scoped names use `__` |
| `/api/v1/meta.json` | Counts, Solid versions tested, rules version, freshness |
| `/api/v1/solid.json` | Solid dist-tags and surface hashes |
| `/api/v1/events.json` | Recent new-package, status, version and dataset events |
| `/api/v1/gate.json` | Publish-gate streak, required and remaining days, readiness, recorded fixture state and check time |
| `/api/v1/controls.json` | Control-day history with grouped failure reasons and audit state |
| `/api/v1/validation.json` | Deploy-recorded schema validation: timestamp, targets, problems |
| `/api/v1/canary.json` | Advisory `solid-js@next` channel: latest smoke cell per package; valid but empty before the first canary run |
| `/api/v1/api-check.json` | Recorded deployed-API check: outcome, endpoints, problems, fixture verdict and blocker issue; an edition with no recorded check publishes an `error` body |

`gate.json`, `controls.json`, `validation.json`, `canary.json` and `api-check.json` are
described by [`gate.schema.json`](packages/schema/schemas/gate.schema.json),
[`controls.schema.json`](packages/schema/schemas/controls.schema.json),
[`validation.schema.json`](packages/schema/schemas/validation.schema.json),
[`canary.schema.json`](packages/schema/schemas/canary.schema.json) and
[`api-check.schema.json`](packages/schema/schemas/api-check.schema.json);
each response names its schema in a `$schema` field.

`pnpm check:live` fetches those endpoints from the deployed site and validates
every body against its schema, failing on a drift, a `$schema` that names the
wrong document, or an `api-check.json` older than a day (a recorder that
stopped writing). It needs network access, so it is not part of `pnpm test`.
Pass `--base <url>` to check a preview or a local build instead, or `--strict`
to fail when `fixtures/live/controls.json` is behind the deployed answer
(`pnpm smoke:fixture` regenerates that fixture from the control log). The Verify
workflow runs the check on every scheduled run, keeps a schema-drift issue and a
separate recorder-staleness issue, and proposes the fixture refresh as a pull
request from `automation/api-fixture` rather than pushing to a protected `main`;
the refresh procedure is in [`docs/runbooks/verify.md`](docs/runbooks/verify.md).

Data is licensed **CC BY 4.0**; code is **MIT**. An attribution example is in
[`LICENSE-DATA`](LICENSE-DATA).

## Requirements

| Runtime | Supported |
|---|---|
| Node.js | 22.12 or newer |
| pnpm | 9.15.4 (pinned in `packageManager`) |
| Browsers | Current Chrome, Edge, Firefox and Safari for the tracker |

## Contributing

Contributions of every size are welcome — especially **corrections with
evidence**.

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`GOVERNANCE.md`](GOVERNANCE.md).
- Pick a [`good first issue`](https://github.com/JoeyHammoth/SolidGround/labels/good%20first%20issue).
- Correct a status with the [correction form](https://github.com/JoeyHammoth/SolidGround/issues/new?template=correct-status.yml).
- Add a package with the [addition form](https://github.com/JoeyHammoth/SolidGround/issues/new?template=add-package.yml).
- Ask questions in [Discussions](https://github.com/JoeyHammoth/SolidGround/discussions).

Run `pnpm test` and `pnpm typecheck` before opening a pull request.

## Support and security

Questions: [Discussions](https://github.com/JoeyHammoth/SolidGround/discussions).
Bugs and data corrections: [Issues](https://github.com/JoeyHammoth/SolidGround/issues).
Security: **do not** open a public issue — see [`SECURITY.md`](SECURITY.md).

## Licence and disclaimer

- Code: [MIT](LICENSE).
- Data, registry and documentation: [CC BY 4.0](LICENSE-DATA).
- Code of Conduct: adapted from Contributor Covenant 3.0, CC BY-SA 4.0.

**Solid Ground is a community project and is not affiliated with or endorsed by
the SolidJS team.** "SolidJS" is used descriptively to distinguish the framework
from the unrelated Solid decentralised-web project. Solid's
[Media & Brand](https://www.solidjs.com/media) guidance is respected; no Solid
logo is used. Status emoji are plain Unicode so the data stays accessible.

## Acknowledgements

Thanks to the SolidJS maintainers for a clear migration guide, to the library
maintainers who document their Solid 2 work in public, and to everyone who files
a correction instead of a complaint.
