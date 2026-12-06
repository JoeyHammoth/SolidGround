# @solid-ground/cli

Check a project's Solid-related dependencies against the Solid Ground dataset
and print what is ready, what blocks a SolidJS 2 upgrade, and what is not
tracked.

The first npm release is pending
[#127](https://github.com/JoeyHammoth/SolidGround/issues/127). Once published:

```bash
npx @solid-ground/cli check package.json
```

From a clone, use `pnpm check:app /path/to/package.json`.

## Usage

```text
solid-ground check <package.json|package-lock.json|pnpm-lock.yaml|yarn.lock> [--data <dir>]
```

The command exits `0` when nothing blocks the upgrade, `1` when a tracked
dependency is `blocked`, `in-progress`, `prerelease` or `unknown`, and `2` on a
usage error. It reads files only; it never installs or executes project code.

The package includes the dataset snapshot from its release. Pass `--data <dir>`
with a newer edition to override it.

Data comes from the [Solid Ground dataset](https://joeyhammoth.github.io/SolidGround/).
