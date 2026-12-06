# Release the CLI (`@solid-ground/cli`)

**Status: blocked on [#127](https://github.com/JoeyHammoth/SolidGround/issues/127).**
The workflow exists so the release path is reviewable now, but it is manual
only, defaults to a dry run, and refuses to publish until the package shape is
fixed. Do not remove those guards as part of an unrelated change.

## Before the first publish

1. Close #127 with the scope owner, the final package name and the first release
   version recorded.
2. Change `packages/cli/package.json`:
   - `"name": "@solid-ground/cli"` and `"private": false`;
   - `bin` points at built JavaScript (for example `./dist/index.js`), not
     `./src/index.ts`, and the file starts with `#!/usr/bin/env node`.
3. Confirm the build still produces `dist/index.js`. It bundles the private
   workspace imports with esbuild and leaves `dependencies` empty, so the
   tarball never installs a `workspace:*` specifier.
4. Add an npm automation token as the repository secret `NPM_TOKEN`.
5. Configure the `npm` environment with required reviewers. The workflow job
   waits for that approval before it sees the token.

## Dry run

Run `pnpm run check:cli-pack` first. It packs, installs into an empty project
and runs the linked bin; CI does the same on every change.

Then run **Actions → Publish CLI → Run workflow** with `dry_run` checked.
Confirm:

- the guard passes against the scoped, non-private package;
- the build emits the `bin` target;
- the packed tarball contains the built file, README and licence, and no tests
  or workspace source;
- `pnpm publish --dry-run` reports the expected name and version.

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
