# Maintainers: attestations and the reusable workflow

Two ways a library maintainer can add evidence that Solid Ground does not
collect on its own. Neither changes a status automatically: a status still comes
from the evidence rules, and a claim that conflicts with the scan or smoke
result is shown as disputed rather than accepted.

## Attest to your package

An attestation is a named, dated claim with a public evidence link and an
expiry. It is a reviewed pull request that edits the package's registry entry;
there is no separate database and no form that writes data.

1. **Run the evidence first.** A workflow run that installs Solid 2 and runs your
   own tests is the strongest link you can cite. The reusable workflow below
   produces one.
2. **Edit `registry/packages/<slug>.yml`.** Keep every existing field and add the
   claim under `attestations`:

```yaml
attestations:
  - claim: ready
    version: 2.0.0
    evidence: https://github.com/owner/repo/actions/runs/123456789
    attestedBy: github:owner
    expires: 2027-03-06
```

`claim` is one of the published statuses. `attestedBy` is a public
`github:` or `npm:` handle, never an email. `evidence` must be `https://`.
`expires` is an ISO date; the project default is 90 days, and the engine stops
counting the claim after it passes.

3. **Open the pull request** with the normal template and say you maintain the
   package. CI validates the registry against
   [`registry-entry.schema.json`](../../packages/schema/schemas/registry-entry.schema.json),
   and a maintainer reviews the evidence before merging. A claim that
   contradicts the scan or smoke evidence stays visible in the record as
   disputed, with the reason.

### Evidence rules

`pnpm validate registry` enforces these before a reviewer reads the claim:

- the link must be `https://` on an allowed host: `github.com`,
  `gist.github.com`, `raw.githubusercontent.com`, `npmjs.com` or
  `www.npmjs.com`. A link to an arbitrary domain is rejected, because it is not
  a public record a reviewer can audit;
- it must point at a specific run, pull request, release or package, not a host
  root, and it must not carry credentials;
- `attestedBy` must be a public `github:<handle>` or `npm:<handle>`;
- `expires` must be a real `YYYY-MM-DD` date (the default is 90 days from
  merge), not a string that merely looks like one.

CI also runs `pnpm evidence:check`, which probes every cited link. A link that
returns 404 or 410, or cannot be reached, fails the pull request. A host that
refuses an anonymous probe (401, 403, 405 or 429) or returns a 5xx is reported
as a warning, so a rate limiter does not block an otherwise sound claim. The
check runs before any request when the registry has no attestations.

For a cited GitHub Actions run, `pnpm evidence:runs` is the stronger check. It
asks the GitHub API whether the run exists, belongs to the repository named in
the link, and completed successfully. A run that belongs to another repository
or concluded anything other than `success` is a failure; an unfinished run or a
rate-limited request is a warning. Set `GH_TOKEN` to raise the rate limit. This
command is networked and is not part of the offline gate; run it when reviewing
a claim, especially one whose only evidence is a run.

If a status is simply wrong, the
[“Correct a package status”](https://github.com/JoeyHammoth/SolidGround/issues/new?template=correct-status.yml)
form is the faster path; you do not need an attestation to report a bug.

## Run your tests against Solid 2

[`reusable-solid2-check.yml`](../../.github/workflows/reusable-solid2-check.yml)
is a reusable workflow. It pins `solid-js` in your dependency graph and runs
your test command once per version, so the run itself is the evidence.

```yaml
name: Solid 2

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  compatibility:
    uses: JoeyHammoth/SolidGround/.github/workflows/reusable-solid2-check.yml@main
    with:
      test-command: pnpm test
      install-command: pnpm install --no-frozen-lockfile
```

Defaults test `["latest","next"]` on Node 22 with pnpm. Inputs:

| Input | Default | Notes |
|---|---|---|
| `solid-versions` | `["latest","next"]` | A JSON array; any version or dist-tag npm accepts |
| `install-command` | `pnpm install --no-frozen-lockfile` | Must be lockfile-free, because the pin changes `package.json` |
| `test-command` | `pnpm test` | Your own suite, run once per version |
| `node-version` | `22` | Installed by `actions/setup-node` |
| `working-directory` | `.` | For a package inside a monorepo |

The workflow rewrites any direct `solid-js` declaration and both override
fields in the ephemeral checkout, then installs. npm and pnpm are supported
directly; for Yarn, put `corepack enable &&` in front of the install command.

A package inside a pnpm workspace is installed with the whole workspace unless
the directory is a workspace member of its own. For a fixture or a package that
should be treated as standalone, add `--ignore-workspace` to the install
command. This repository's `.github/workflows/reusable-self-test.yml` does
exactly that against `fixtures/reusable-consumer`, so a change to the workflow
is exercised before it merges.

### How the workflow itself is tested

`.github/workflows/reusable-self-test.yml` calls the reusable workflow from the
same repository:

```yaml
jobs:
  consumer:
    uses: ./.github/workflows/reusable-solid2-check.yml
    with:
      working-directory: fixtures/reusable-consumer
      install-command: pnpm install --no-frozen-lockfile --ignore-workspace
      test-command: pnpm test
```

`fixtures/reusable-consumer` is a minimal standalone package with its own
`solid-js` dependency and an import test. The job runs when the workflow, the
fixture or the self-test changes, so pinning, install, import and the
resolved-version summary are exercised before a change merges. The same fixture
is installed under Harden-Runner's block-mode allowlist in
`harden-egress-trial.yml`.

What this does **not** cover is the cross-repository hop. A maintainer calls
`uses: JoeyHammoth/SolidGround/.github/workflows/reusable-solid2-check.yml@main`
from their own repository, which also depends on GitHub resolving that
`owner/repo/path@ref` reference, the caller's token permissions, checks out the
caller's repository, and behaves differently for fork pull requests. A local
`uses: ./…` call proves the workflow logic, not those pieces.

A private scratch repository, `solidground-reusable-fixture`, was the intended
home for that test, but the project tokens are scoped to `SolidGround` and
cannot see, create or push it, so it cannot be maintained from CI. The in-repo
fixture is the current substitute. To close the gap, run
the snippet above from a repository you control, or give the self-test a
consumer repository and a token that can read it; until then, treat the
self-test as workflow coverage, not as proof that cross-repo access works.

Limits worth knowing:

- It runs your tests, so a failing suite fails the job. That is the point: a
  green run is a claim you can cite, not a guarantee for every consumer.
- The run has a read-only token and no secrets. Nothing is dispatched back to
  Solid Ground, and the result is not trusted on its own.
- Overrides can mask a range your package publishes. The evidence is that your
  code runs on that Solid version, not that your declared peer range is right;
  publish the range separately.
- A monorepo whose tests build every package may need a narrower
  `test-command`; do not report a green run for a package the command did not
  exercise.

## What happens to inbound evidence

v1 reviews the link by hand and stores the claim in the registry, with expiry.
The v2 plan verifies the workflow run through the GitHub API and checks that the
run belongs to the repository named in the claim, then re-runs the generic
checks before counting the result. Until then, treat a link as a pointer a human
has read, not as an automated verdict.
