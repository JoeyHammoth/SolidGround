# Release the CLI (`@solid-ground/cli`)

**Status: the dry run passes; the first publish waits on npm credentials.** The
scope, name, owner and version are recorded in
[ADR 0007](../adr/0007-cli-package-scope.md). The workflow is manual only,
defaults to a dry run, and runs only from `main` after environment approval.

## Before the first publish

1. Create or join the npm organisation `@solid-ground` as `JoeyHammoth`. The
   registry confirms `@solid-ground/cli` is unpublished, not that the scope is
   unclaimed.
2. Add an npm automation token as the repository secret `NPM_TOKEN`. It must be
   allowed to publish `@solid-ground/cli`.
3. Confirm the `npm` environment still requires `JoeyHammoth` and only allows
   `main`. It already has that policy; the token is visible only after approval.
4. Confirm the build still produces `dist/index.js` and `dist/index.json`. It
   bundles the private workspace imports with esbuild, leaves `dependencies`
   empty, and ships the dataset snapshot used by the default `check` path.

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
- `npm publish --dry-run` reports `@solid-ground/cli@0.1.0`.

**Checked 2026-12-06:** [run 47630083160](https://github.com/JoeyHammoth/SolidGround/actions/runs/47630083160)
passed: 5 files, 56.6 kB, `+ @solid-ground/cli@0.1.0`. Its
`npm warn publish This command requires you to be logged in ... (dry-run)` is
expected — a dry run does not authenticate, so it proves the guard, the build
and the tarball, not the token. Rerun it after `NPM_TOKEN` exists to check the
credential too, or go straight to the publish with `dry_run` unchecked.

## Publish

Run the same workflow with `dry_run` unchecked and approve the `npm`
environment. The job publishes with `--provenance` and `--access public`; the
OIDC token, not a long-lived credential, signs the provenance.

Verify:

```bash
npm view @solid-ground/cli version dist.integrity
npm view @solid-ground/cli --json | jq '.dist.attestations'
```

Then update README, `SUPPORT.md`, the design doc and the wiki to show the
published command, and close #127 with the version and a link to the run.
