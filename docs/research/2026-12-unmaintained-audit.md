# Audit: the 53 `unmaintained` verdicts

**Question (2026-12-13):** the published edition marks 53 of 124 packages
`unmaintained`. Are any of those mislabels?

**Answer: no.** Every one has a newest release older than the policy's
18-month window, and the stated month count agrees with the record's own
release dates. Two are additionally deprecated on npm. No record was
`unmaintained` only because of an archived repository. The collector now reads
that signal: two of the 53 (`solid-orbit` and `solid-algo-wallets`) are archived
upstream, and both are stale by release age as well, so the archive flag adds a
reason without changing a verdict.

## Method

Read every record from the published edition (`origin/data`, collected
2026-12-13T00:00:10Z, against Solid `2.0.5` and rules `2026.11.1`). For each
`unmaintained` record:

1. Take the newest `lines[].publishedAt`, which is the newest retained release.
2. Compute its age at the collection timestamp and compare it with the
   policy's `unmaintainedAfterMonths: 18` in `rules/status-policy.yml`.
3. Compare that age with the month count the engine wrote into `reasons`.
4. Check the deprecated and archived reasons against the record's line data.

## Findings

| Check | Result |
|---|---|
| Records marked `unmaintained` | 53 |
| Newest release at least 18 months old | 53 of 53 |
| Newest release inside the 18-month window | 0 |
| No release date on any retained line | 0 |
| Stated months disagree with the newest release by more than one | 0 |
| Deprecated on npm as well as stale | 2 (`@motionone/solid`, `uplot-solid`) |
| Archived repository reason | 0 |

The oldest are `solid-orbit` (73 months), `solid-styled-jsx` (65) and
`solid-dnd-directive` (62). The ten closest to the boundary:

| Package | Newest release | Age at check | Stated |
|---|---|---|---|
| `@thednp/solid-color-picker` | 2025-05-28 | 18.5 months | 18 |
| `tiptap-solid` | 2025-05-08 | 19.2 | 19 |
| `solid-feather-icon` | 2025-04-27 | 19.5 | 19 |
| `lexical-solid` | 2025-04-18 | 19.8 | 19 |
| `solid-focus-trap` | 2025-03-16 | 20.9 | 20 |
| `@modular-forms/solid` | 2025-03-01 | 21.4 | 21 |
| `solid-hcaptcha` | 2025-02-28 | 21.4 | 21 |
| `solid-uppy` | 2025-02-10 | 22.0 | 22 |
| `solid-presence` | 2025-01-29 | 22.4 | 22 |
| `solid-transition-group` | 2025-01-29 | 22.4 | 22 |

Only the colour picker is within a month of the window; a single release
before 2026-06-13 would have kept it out, and one after that point flips it
back.

## Repository state

The collector treats every failed repository lookup as unknown, so a renamed or
deleted repository is invisible in the dataset. `pnpm audit:repos --data data`
resolves all 111 repository URLs against the GitHub REST API and names them. On
2026-12-13 it reported 106 live, 2 archived and 3 missing (404), with no failed
lookups:

| Repository | Package | Status |
|---|---|---|
| `andgate/solid-orbit` | `solid-orbit` | archived, `unmaintained` |
| `SilentRhetoric/solid-algo-wallets` | `solid-algo-wallets` | archived, `unmaintained` |
| `pureliani/solid-query` | `@gapu/solid-query` | missing (404), `ready` |
| `Vexcited/solid-hcaptcha` | `solid-hcaptcha` | missing (404), `unmaintained` |
| `wundergraph/wundergraph` | `@wundergraph/solid-query` | missing (404), `unmaintained` |

A 404 is not evidence of abandonment. It usually means the repository was
renamed or made private, and the two `unmaintained` records here rest on release
age regardless. `pureliani/solid-query` was checked directly on 2026-12-14: the
author's GitHub account exists but the repository was deleted, not renamed, and
no replacement repository is published. The one worth a follow-up is
`@gapu/solid-query`: it is `ready` because a published release admits Solid 2,
but the repository link inherited from npm no longer resolves, so a reader
cannot inspect the code.

## Limitations

- **Finished is not abandoned.** The policy is release-based, so small,
  complete primitives (`solid-presence`, `solid-focus-trap`,
  `solid-transition-size`, `solid-list`) are `unmaintained` even though their
  last release may still work. The site says "no release for 18 months", not
  "abandoned"; changing the rule would need a new policy version.
- **Archive signal.** The collector now records the GitHub `archived` flag
  (`upstream.isArchived`, added 2026-12-13). It needs a `GITHUB_TOKEN`, dedupes
  by repository and fails soft to `false`, so a repository that is renamed or
  deleted is unknown rather than archived; the three 404 repositories above are
  listed by `pnpm audit:repos`, which the collector deliberately does not fail
  on. Two archived repositories are in this set, and both had already crossed
  the release window.
- Staleness is evaluated before compatibility, so these 53 are not also
  assessed as `blocked` even when their newest range excludes Solid 2. That is
  the documented order in `docs/METHODOLOGY.md`.

## Reproduce

```bash
mkdir -p /tmp/sg-data && git archive origin/data | tar -x -C /tmp/sg-data
node -e '
const fs=require("fs");const now=new Date("2026-12-13T00:00:10Z");
for(const f of fs.readdirSync("/tmp/sg-data/packages")){
  const r=JSON.parse(fs.readFileSync("/tmp/sg-data/packages/"+f,"utf8"));
  if(r.status!=="unmaintained")continue;
  const dates=r.lines.map(l=>l.publishedAt).filter(Boolean).sort();
  const newest=dates.at(-1);
  const months=(now-new Date(newest))/(1000*60*60*24*30.4375);
  if(months<18)console.log("UNDER WINDOW",r.name,newest);
}'
```

No code or data change follows from this audit. Re-run it when the policy
window changes or when the collector starts fetching repository state.

```bash
# Which repositories are archived, gone or unreachable.
GITHUB_TOKEN=… pnpm audit:repos --data data
```
