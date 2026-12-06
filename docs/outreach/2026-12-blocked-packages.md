# Maintainer outreach drafts: the four blocked packages (December 2026)

**Not sent.** These are drafts for a human maintainer to review, adapt and send
from a personal account. Solid Ground's methodology forbids opening issues on
other repositories automatically and forbids unsolicited bulk outreach; nothing
here should be posted by a workflow.

Snapshot: the published edition of 2026-12-05, checked against Solid `2.0.4`.
Weekly downloads are context, not a ranking. Record each send, reply and
correction in [`TRACKING.md`](TRACKING.md); do not edit a draft in place after
it has been sent.

| Package | Weekly downloads | Newest stable | Declares | Repository |
|---|---:|---|---|---|
| `@tanstack/solid-virtual` | ≈4.3M | 3.13.59 | `solid-js: ^1.3.0` | [TanStack/virtual](https://github.com/TanStack/virtual) |
| `vite-plugin-solid` | ≈2.26M | 2.11.17 | `solid-js: ^1.7.2` | [solidjs/solid-vite-plugin](https://github.com/solidjs/solid-vite-plugin) |
| `@solidjs/start` | ≈323k | 2.2.4 | `solid-js: ^1.9.15` | [solidjs/solid-start](https://github.com/solidjs/solid-start) |
| `@suid/material` | ≈3.3k | 0.19.0 | `solid-js: ^1.9.7` | [swordev/suid](https://github.com/swordev/suid) |

## Guardrails

- Prefer the repository's own Discussions, Q&A or feature-request template. Do
  not open a bare "please support Solid 2" issue where the project asks for a
  different channel.
- One message per package. Do not ping a maintainer again without a reply.
- Send from a personal account, not a bot. Do not CC other maintainers or post
  the same text across repositories.
- A link to public work is the ask. Do not request a timeline, and do not imply
  the project owes an upgrade.
- If the reply corrects the record, use the correction form and close the loop.

## Shared toolkit

- Package page pattern:
  `https://joeyhammoth.github.io/SolidGround/packages/<name with / → __>/`
- Reusable Solid 2 workflow and attestation shape:
  <https://github.com/JoeyHammoth/SolidGround/blob/main/docs/runbooks/maintainers.md>
- Correction form:
  <https://github.com/JoeyHammoth/SolidGround/issues/new?template=correct-status.yml>
- Migration guide: <https://docs.solidjs.com/migration/from-solid-1>

A maintainer who wants to check their own suite can add:

```yaml
jobs:
  solid2:
    uses: JoeyHammoth/SolidGround/.github/workflows/reusable-solid2-check.yml@main
    with:
      test-command: pnpm test
```

The workflow runs their tests once on `solid-js@latest` and once on `next`,
using a read-only token. A green run can be cited as attestation evidence.

## 1. `@tanstack/solid-virtual`

**Where:** TanStack/virtual Discussions or the issue template the repository
uses for feature requests. **Subject:** Solid 2 compatibility for
@tanstack/solid-virtual

> Hi <maintainer>,
>
> I maintain Solid Ground (<https://joeyhammoth.github.io/SolidGround/>), a
> community tracker of SolidJS 2 readiness. It is not affiliated with the
> SolidJS team.
>
> We currently list `@tanstack/solid-virtual` as **blocked** because the newest
> stable release (3.13.59) declares `solid-js: ^1.3.0`, so it does not admit
> Solid 2:
> <https://joeyhammoth.github.io/SolidGround/packages/@tanstack__solid-virtual/>
>
> If there is public work toward Solid 2 that we have missed, a link is enough
> for us to correct the record. If you want to check the current code without
> changing the published range, this reusable workflow runs your suite once on
> `solid-js@latest` and once on `next`:
> <https://github.com/JoeyHammoth/SolidGround/blob/main/docs/runbooks/maintainers.md>
>
> A passing run can be recorded as a dated attestation, or you can use the
> correction form:
> <https://github.com/JoeyHammoth/SolidGround/issues/new?template=correct-status.yml>
>
> No reply is needed if this is not useful.

## 2. `vite-plugin-solid`

**Where:** solidjs/solid-vite-plugin — check for an existing Solid 2 tracking
issue first; if one exists, link it instead of opening a new thread. **Subject:**
Solid 2 tracking for vite-plugin-solid

> Hi <maintainer>,
>
> I maintain Solid Ground (<https://joeyhammoth.github.io/SolidGround/>), a
> community SolidJS 2 readiness tracker. It is not affiliated with the SolidJS
> team.
>
> `vite-plugin-solid` is listed as **blocked** because 2.11.17 declares
> `solid-js: ^1.7.2`. If the Solid 2 work is already tracked in this repository,
> a link to the issue, branch or milestone will let us correct the record:
> <https://joeyhammoth.github.io/SolidGround/packages/vite-plugin-solid/>
>
> For a quick check, the reusable workflow tests your suite against
> `solid-js@latest` and `next` without touching your published range:
> <https://github.com/JoeyHammoth/SolidGround/blob/main/docs/runbooks/maintainers.md>
>
> If the status is wrong today, the correction form is the fastest path:
> <https://github.com/JoeyHammoth/SolidGround/issues/new?template=correct-status.yml>
>
> No reply is needed if this is not useful.

## 3. `@solidjs/start`

**Where:** solidjs/solid-start — this is a SolidJS-organisation package, so ask
for a tracking link rather than proposing work. **Subject:** Solid 2 tracking
link for @solidjs/start?

> Hi <maintainer>,
>
> Solid Ground (<https://joeyhammoth.github.io/SolidGround/>) is a community
> SolidJS 2 readiness tracker, not affiliated with the SolidJS team.
>
> We list `@solidjs/start` as **blocked** because 2.2.4 declares
> `solid-js: ^1.9.15`. I assume the Solid 2 line is planned in this repository;
> if there is a public issue, branch or milestone, a link would let us point
> readers at it instead of saying no work is visible:
> <https://joeyhammoth.github.io/SolidGround/packages/@solidjs__start/>
>
> There is a reusable workflow that runs a package's own tests against
> `solid-js@latest` and `next` if that is useful for the migration:
> <https://github.com/JoeyHammoth/SolidGround/blob/main/docs/runbooks/maintainers.md>
>
> Corrections: <https://github.com/JoeyHammoth/SolidGround/issues/new?template=correct-status.yml>
>
> Thanks for the work on the Solid 2 line.

## 4. `@suid/material`

**Where:** swordev/suid issue tracker or Discussions. **Subject:** Solid 2
support in @suid/material

> Hi <maintainer>,
>
> I maintain Solid Ground (<https://joeyhammoth.github.io/SolidGround/>), a
> community tracker of SolidJS 2 readiness; it is not affiliated with the
> SolidJS team.
>
> We list `@suid/material` as **blocked** because 0.19.0 declares
> `solid-js: ^1.9.7`. If Solid 2 support is already planned or in progress, a
> link to the issue or branch will let us correct the entry:
> <https://joeyhammoth.github.io/SolidGround/packages/@suid__material/>
>
> The migration guide is at
> <https://docs.solidjs.com/migration/from-solid-1>, and this reusable workflow
> can run your suite against `solid-js@latest` and `next` without changing your
> published range:
> <https://github.com/JoeyHammoth/SolidGround/blob/main/docs/runbooks/maintainers.md>
>
> If the status is wrong, the correction form is here:
> <https://github.com/JoeyHammoth/SolidGround/issues/new?template=correct-status.yml>
>
> No reply is needed if this is not useful.
