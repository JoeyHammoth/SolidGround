# Outreach tracking

The drafts in [`2026-12-blocked-packages.md`](2026-12-blocked-packages.md) are
**not sent**. This table is the record of what actually happened, so the
project can tell an unanswered draft from a delivered message and can close the
loop when a maintainer corrects the dataset.

## How to use it

1. Only a person sends outreach, from a personal account, through the channel
   the repository asks for. No workflow posts here.
2. After sending, fill `Sent`, `Channel` and `Sent by`, and set `Status` to
   `sent`.
3. When a reply arrives, record its date and what it said in `Reply`. If it
   links public work, add that link.
4. If the reply corrects the record, open a correction or a data change, link it
   under `Record change`, and set `Status` to `corrected`.
5. A declined offer is `declined`; a sent message with no reply after 30 days
   is `no reply`. Neither is a reason to send again without new information.

Status values: `not sent`, `sent`, `replied`, `corrected`, `declined`,
`no reply`.

## Status

Snapshot: 2026-12-15.

The `@suid/material` row was removed after the 2026-12-14 edition moved that
package to `unmaintained`; no outreach draft is needed for it.

| Package | Draft | Channel | Sent | Sent by | Reply | Record change | Status |
|---|---|---|---|---|---|---|---|
| `@tanstack/solid-virtual` | [draft](2026-12-blocked-packages.md#1-tanestacksolid-virtual) | TanStack/virtual Discussions | — | — | — | — | not sent |
| `vite-plugin-solid` | [draft](2026-12-blocked-packages.md#2-vite-plugin-solid) | solidjs/solid-vite-plugin | — | — | — | — | not sent |
| `@solidjs/start` | [draft](2026-12-blocked-packages.md#3-solidjsstart) | solidjs/solid-start | — | — | — | — | not sent |

## What counts as a correction

A reply that says "we support Solid 2 in the next release" is not a correction
until a published version admits it. Record the claim in `Reply`, then change
the dataset only when a release or a public branch makes it checkable. The
correction form and the attestation rules are the same ones every contributor
uses; a maintainer's message is evidence, not an override.
