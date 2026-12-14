# Release the CLI (`@solid-ground/cli`)

**Status: `0.1.0` is published (2026-12-13) from a local staged release.** The
scope, name, owner and version are recorded in
[ADR 0007](../adr/0007-cli-package-scope.md). The `publish-cli.yml` workflow is
manual only, defaults to a dry run, and runs only from `main` after environment
approval; it has not been run since staged publishing landed.

## What the registry requires now

npm refuses a direct upload from a granular access token whose publishing
permission is **Read and write (stage only)**:

```
npm error This token can only publish to a staging area. (E_STAGE_REQUIRED)
```

A stage-only token stages a version and a maintainer promotes it with
two-factor authentication; the token can never promote its own upload. That is
the credential this project holds, so every release is two steps: stage, then
approve.

`npm stage` only exists from **npm CLI 11.15.0 / Node 22.14.0**. The npm bundled
with this repository's Node has no `stage` command, so the commands below run
`npx --yes npm@latest`. Nothing here needs a global install.

## Stage a version

Build first, so the packed tarball is the one the guard and the pack check
already exercised:

```bash
pnpm run check:cli-pack
pnpm --filter @solid-ground/cli build
cd packages/cli
npx --yes npm@latest stage publish --access public
```

`npm stage publish` accepts `--access` and `--tag` and does not prompt for 2FA.
It prints the stage id, which the approval step needs:

```
+ @solid-ground/cli@0.1.0 (staged with id 9005fb72-faf9-438d-ab97-ba10ca092c2d)
```

| Version | Stage id                                | Outcome |
| ------- | --------------------------------------- | ------- |
| `0.1.0` | `9005fb72-faf9-438d-ab97-ba10ca092c2d`  | approved 2026-12-13, `latest` |
| `0.1.1` | `2031ca61-f111-4d35-aa9b-9531192cab36`  | staged 2026-12-14, awaiting 2FA |

Inspect the queue before approving — `status: validating` becomes `staged` once
the registry has checked the tarball and its metadata:

```bash
npx --yes npm@latest stage list @solid-ground/cli
npx --yes npm@latest stage view <stage-id>
```

## Approve the staged version

Either approve on npmjs.com (the staged version appears in the package's staging
queue) or from the CLI with a current authenticator code:

```bash
npx --yes npm@latest stage approve <stage-id> --otp=<code>
```

Approval is the only step that needs 2FA, and a token set to bypass 2FA does not
bypass it. Once approved, `npm view @solid-ground/cli version dist-tags` must
report the new version on `latest`.

**The first staged publish also creates a placeholder `0.0.0-stage` version**,
which is publicly visible while the staged version is not. `0.1.0`'s placeholder
is deprecated; deprecate the next one the same way:

```bash
npx --yes npm@latest deprecate "@solid-ground/cli@0.0.0-stage" "Placeholder from npm staged publishing; use the latest release."
```

## Provenance

A local staged publish carries **no provenance**: attestations need the GitHub
OIDC token, which only a workflow run has. If a release must be attested,
publish it from **Actions → Publish CLI** with the `NPM_TOKEN` secret and the
`npm` environment approval. The workflow's real publish now stages instead of
uploading directly, so that path also ends in an approval.

## Dry run

Run `pnpm run check:cli-pack` first. It packs, installs into an empty project,
runs the linked bin with no arguments, then checks a blocked fixture and expects
exit `1` and a blocking report. CI does the same on every change.

Then run **Actions → Publish CLI → Run workflow** with `dry_run` checked and
approve the `npm` environment. Confirm:

- the guard (`packages/cli/scripts/check-publishable.ts`) passes against the
  scoped, non-private package;
- the build emits the `bin` target and the snapshot;
- the packed tarball contains `dist/index.js`, `dist/index.json`, README and
  licence, and no tests or workspace source;
- `npm publish --dry-run` reports `@solid-ground/cli@<version>`.

**Checked 2026-12-06:** [run 47630083160](https://github.com/JoeyHammoth/SolidGround/actions/runs/47630083160)
passed: 5 files, 56.6 kB, `+ @solid-ground/cli@0.1.0`. Its
`npm warn publish This command requires you to be logged in ... (dry-run)` is
expected — a dry run does not authenticate, so it proves the guard, the build
and the tarball, not the token. A dry run uploads nothing, so it stays on plain
`npm publish`; only the real publish needs `npm stage`.

**Checked 2026-12-13:** run
[49277459789](https://github.com/JoeyHammoth/SolidGround/actions/runs/49277459789)
passed for `0.1.1` from `main` — 5 files, `+ @solid-ground/cli@0.1.1` — after
the `npm` environment was approved. Because it was a dry run it says nothing
about the stage step, and the repository has no `NPM_TOKEN` (neither
repository-level nor on the `npm` environment), so a real dispatch would fail at
authentication. Until that secret exists, the workflow can only dry-run and
staging is done locally with the stage-only token.

## Verify a release

Check the registry, then install what a user would get:

```bash
npm view @solid-ground/cli version dist-tags dist.integrity
npm view @solid-ground/cli --json | jq '.dist.attestations'
```

```bash
cd "$(mktemp -d)" && printf '{"name":"cli-check","private":true}\n' > package.json
npm install @solid-ground/cli@<version> --no-audit --no-fund
npx @solid-ground/cli check package.json   # no dependencies: exit 0
```

Exit `2` on a bad invocation, `1` when a tracked dependency blocks the upgrade.
An unsupported filename must print `solid-ground: unsupported input …` and the
usage line, with no stack trace.

Then update README, `SUPPORT.md`, the design doc and the wiki to show the
published command, and close #127 with the version and a link to the run.
