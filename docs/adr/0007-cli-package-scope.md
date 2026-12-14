# ADR 0007: Publish the CLI as `@solid-ground/cli`

- **Status:** accepted
- **Date:** 2026-12-06

## Context

The unscoped npm name `solid-ground` belongs to an unrelated package, so
`npx solid-ground` is not this project. #127 owns the release decision. The
registry returns `404` for `@solid-ground/cli`, which confirms that package name
is unpublished; it does not prove the `@solid-ground` scope is unclaimed.

The package now bundles to one `dist/index.js` with esbuild, has no runtime
dependencies, ships README and MIT licence, and CI installs and runs the packed
tarball. What remains is who owns the npm scope and credential, the final name,
the first version, and who may trigger a publish.

## Decision

- **Name:** `@solid-ground/cli`.
- **Scope owner:** JoeyHammoth, the repository owner and sole maintainer. The
  npm organisation `@solid-ground` must be created or joined by that account
  before the first publish.
- **First version:** `0.1.0`, shipping the `check` command only.
- **Publish path:** `.github/workflows/publish-cli.yml`, manual and dry-run by
  default, on `main`, in the protected `npm` environment with JoeyHammoth as
  required reviewer. The `NPM_TOKEN` secret is visible only to that job, and
  provenance is published through GitHub OIDC.
- **Data:** the tarball includes the current fixture index as an offline
  snapshot; `--data` points at a fresher edition.
- **Docs:** README and support docs keep the clone command until the package
  exists on npm.

## Consequences

- The first publish waits on an npm organisation and token, not on code.
- A release is tied to a commit by provenance and can only start from `main`
  after environment approval.
- The bundled snapshot ages with the release; users can override it with
  `--data`, and a later release refreshes it.
- If the `@solid-ground` scope cannot be obtained, this ADR must be superseded
  before the package name changes.

## Update (2026-12-13)

`@solid-ground/cli@0.1.0` is published. The `@solid-ground` organisation exists
and `JoeyHammoth` is its owner, so the naming half of this decision held. The
release itself did not go through the workflow: npm's staged publishing is now
in force, and the account credential is a granular token with *Read and write
(stage only)*. `npm publish` is rejected with `E_STAGE_REQUIRED` even with a
bypass-2FA token; `npm stage publish` (npm 12.2.3 via `npx`, staged id
`9005fb72`) uploaded the tarball and the maintainer approved it with 2FA.

Two consequences above no longer hold as written:

- **The publish path is not workflow-only.** A local staged publish works, and
  is what shipped `0.1.0`. It carries no provenance, so an attested release
  still has to come from `publish-cli.yml`, which now stages rather than
  uploading directly.
- **The `npm` environment approval is not the only human gate.** A stage-only
  token cannot promote its own upload, so every release ends in a maintainer
  approval whether it started on a laptop or in Actions.

The first staged publish also publishes a public `0.0.0-stage` placeholder
version; `0.1.0`'s is deprecated so an install that picks it up is told to move
on. See [the release runbook](../runbooks/release-cli.md).
