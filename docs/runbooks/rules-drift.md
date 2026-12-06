# Rules-drift runbook

The scanner's rules are derived from what Solid publishes, not hand-written.
`Rules drift` (daily at 06:23 UTC) rebuilds the export surface from the current
npm packages and compares it with the committed `rules/solid2-surface.json`.

## When it opens an issue

The job opens one issue, `rules: the Solid 2 export surface moved`, with a table
of what changed per package: the version before and after, and the exports added
or removed. It closes the issue on the next run that finds the surface matching
again. A change the issue already records leaves the run green, so a persistent
difference is announced once.

A new Solid version with no export change still appears in the table: the
surface records the version it was built from, and that version is what the
scanner's evidence claims.

## Reviewing a change

Rules are never rewritten automatically. For each changed package:

1. Read the added and removed names. A removal is a potential new
   `removed-in-2` finding; an addition is a new API the scanner will accept.
2. Update the replacement hints in `rules/removed-apis.yml` where a name moved.
   Detection itself is dynamic and does not depend on this file.
3. Regenerate the committed surface:

   ```bash
   pnpm --filter @solid-ground/scanner surface
   ```

4. Review the diff and commit it. The next run finds no difference and closes
   the issue.

## Running it by hand

```bash
pnpm --filter @solid-ground/scanner exec tsx src/build-surface.ts --out /tmp/surface.json
pnpm run rules:drift -- --observed /tmp/surface.json
```

Pass `--committed <file>` to compare against a surface other than
`rules/solid2-surface.json`. Add `--github-output` only inside Actions, where
`$GITHUB_OUTPUT` exists.
