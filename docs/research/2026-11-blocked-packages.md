# Why the blocked packages are blocked

Generated from the published edition for Solid stable `2.0.5`, rules `2026.11.1`. Regenerate with `pnpm audit:blocked --data data`; `--check` fails when this file is stale.

18 of 128 tracked packages are `blocked`: none has a published stable release that admits Solid 2.

| Package | Latest stable | Declares | Static scan | What blocks it | What would unblock it |
|---|---|---|---|---|---|
| `@better-captcha/solidjs` | `0.8.0` | `^1.5.0` | removed APIs found | declares `^1.5.0`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `@comvi/solid` | `0.8.0` | `^1.8.0` | removed APIs found | declares `^1.8.0`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `@piying/view-solid` | `3.0.1` | `^1.9.9` | removed APIs found | declares `^1.9.9`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `@solidjs/start` | `2.2.5` | `^1.9.15` | removed APIs found | declares `^1.9.15`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `@stitchapi/solid` | `1.0.0-rc.9` | `^1.9.15` | removed APIs found | declares `^1.9.15`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `@suid/material` | `0.19.0` | `^1.9.7` | removed APIs found | declares `^1.9.7`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `@tanstack/solid-virtual` | `3.13.61` | `^1.3.0` | removed APIs found | declares `^1.3.0`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `@thisbeyond/solid-select` | `0.16.0` | `^1.8` | removed APIs found | declares `^1.8`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `@urql/solid-start` | `0.2.0` | `^1.9.10` | removed APIs found | declares `^1.9.10`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `classy-solid` | `0.5.2` | `^1.3.13` | removed APIs found | declares `^1.3.13`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `ew-solid-ui` | `0.0.12` | `^1.9.0` | removed APIs found | declares `^1.9.0`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `lucide-solid` | `1.91.0` | `^1.4.7` | not scanned | declares `^1.4.7`, which excludes 2.x | A release whose peer range admits 2.x and targets `@solidjs/web`. |
| `solid-fontawesome` | `0.3.0` | `^1.9.0` | removed APIs found | declares `^1.9.0`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `solid-markdown` | `2.1.1` | `^1.6.0` | removed APIs found | declares `^1.6.0`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `solid-notifications` | `1.2.0` | `^1.9.4` | removed APIs found | declares `^1.9.4`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `solid-prevent-scroll` | `0.1.11` | `^1.8` | removed APIs found | declares `^1.8`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `solid-theme-provider` | `1.1.1` | `^1.9.0` | removed APIs found | declares `^1.9.0`, which excludes 2.x; published code imports APIs Solid 2 removed | A release ported to Solid 2; a wider peer range alone would not be enough. |
| `vite-plugin-solid` | `2.11.17` | `^1.7.2` | clean | declares `^1.7.2`, which excludes 2.x | Nothing for this package: `@solidjs/vite-plugin` is the successor. |

## Unmaintained window (18 months after the latest stable release)

| Package | Latest stable | Window opens |
|---|---|---|
| `@suid/material` | `0.19.0` | 2026-12-14 |
| `solid-notifications` | `1.2.0` | 2027-01-07 |
| `solid-markdown` | `2.1.1` | 2027-05-29 |
| `classy-solid` | `0.5.2` | 2027-07-04 |
| `@thisbeyond/solid-select` | `0.16.0` | 2027-07-16 |
| `solid-fontawesome` | `0.3.0` | 2027-09-13 |
| `@piying/view-solid` | `3.0.1` | 2027-09-28 |
| `@urql/solid-start` | `0.2.0` | 2027-10-01 |
| `solid-theme-provider` | `1.1.1` | 2027-10-27 |
| `solid-prevent-scroll` | `0.1.11` | 2028-01-31 |
| `@better-captcha/solidjs` | `0.8.0` | 2028-02-14 |
| `@stitchapi/solid` | `1.0.0-rc.9` | 2028-04-22 |
| `vite-plugin-solid` | `2.11.17` | 2028-05-18 |
| `@solidjs/start` | `2.2.5` | 2028-06-08 |
| `@tanstack/solid-virtual` | `3.13.61` | 2028-06-10 |
| `ew-solid-ui` | `0.0.12` | 2028-06-10 |
| `@comvi/solid` | `0.8.0` | 2028-06-11 |
| `lucide-solid` | `1.91.0` | 2028-06-12 |

`@suid/material` is first, on 2026-12-14, unless a release lands before then.

## What this means

- 2 of 18 are blocked by the declared peer range alone; 16 also ship code that imports APIs Solid 2 removed, so a wider range would not be enough.
- `vite-plugin-solid` is superseded by `@solidjs/vite-plugin`, so the useful action is a different package rather than a new release.
- The sandbox probes a real subpath when a package exports no root entry. A pass against a component subpath is recorded in the artifact's `target` field and is never read as a pass against the package root.

## Reproduce

```bash
# Engine reasons for one record.
git show origin/data:packages/@astrojs__solid-js.json | jq .reasons

# Re-run one cell; the artifact names the specifier it probed.
printf '%s' '{"name":"@kobalte/core","version":"2.0.0-alpha.5","solid":"2.0.5","channel":"stable","steps":{"import":true,"build":true,"types":true}}' \
  | pnpm smoke:run
```

