# Site and repository-docs theme

Recorded when the README, wiki and Pages site were rebuilt against
`.agents/docs/SITE_STYLE_GUIDE.md` (v1.3). This note is the audit and the
deviation record the guide asks for; it is not user documentation.

## Theme manifest

The single source is [`site/src/theme.json`](../../site/src/theme.json): site
name, tagline, repository coordinates, and the palette the site and the brand
assets both read.

| Decision | Value | Why |
|---|---|---|
| Archetype | `luminous` | A data site whose job is trust plus freshness; it wants a live-feeling hero without heavy 3D |
| Preset | `aurora` | The tracker row of the preset selection table; the closest match to the existing navy/teal/indigo identity |
| Modifiers | `glow`, `grain` | Two, the maximum. Both are hero/hover only and never sit behind prose |
| Accent hue | teal `#2dd4bf`, indigo `#818cf8` | Existing brand colours, kept rather than replaced |
| Surfaces | navy throughout | The preset tints neutrals toward its accent; this site keeps a navy tint so it stays recognisably Solid Ground |
| Stage kind | `graph` | The hero graphic is a constellation of tracked packages — the project's own subject |
| Motion | `medium` | CSS-only reveals, view transitions, and hover micro-interactions; no smooth-scroll hijacking |

Both themes are first-class. The dark palette is the default; the light palette
is applied with `prefers-color-scheme: light` and re-tuned (darker accents,
lighter surfaces) rather than inverted.

## Graphics

| Asset | Source |
|---|---|
| `.github/assets/banner-{dark,light}.svg` | `node scripts/make-brand-assets.mjs` |
| `docs/assets/hero-constellation-{dark,light}.svg` | same script |
| `docs/assets/social-preview.svg` and `.png` | same script; the PNG is rasterised with headless Chrome |
| `docs/assets/logo.svg` | original mark, not generated |

The generator asserts WCAG contrast for foreground, muted text and both accents
against the background, and `node scripts/make-brand-assets.mjs --check` fails
when a committed asset is stale. The Icons8 raster illustrations
(`hero-blocks.png`, `community-blocks.png`) were removed: they were a
third-party cube graphic whose colours could not follow the theme, and the guide
prefers generated, committed SVG for structural imagery. The constellation is
decorative and deliberately encodes no status, so it cannot go stale when the
dataset changes.

## Deviations from the guide

1. **Astro without Starlight.** The site is already Astro 7 with eight
   hand-built, data-driven pages and a Vitest suite that asserts rendered
   markup. Starlight would replace that routing and add a docs shell this
   project does not need — its documentation is the README, the wiki and
   `docs/`. The guide permits keeping an existing framework with a written
   reason (section 2.1); tokens, motion, accessibility and performance rules
   from sections 6–14 are applied in `site/src/layouts/Base.astro`.
2. **No 3D Stage.** The `graph` hero is a generated SVG rather than a
   WebGL scene. The page's real interactive moment is the filterable package
   table; adding Three.js would exceed the landing JS budget (section 12.1) for
   a decorative gain.
3. **Palette in hex, not OKLCH.** SVG renderers do not reliably parse `oklch()`,
   and the same palette has to feed the banner and social preview. Contrast is
   asserted by the generator instead.
4. **Wiki kept, not removed.** The guide defaults `repoDocs.wiki` to `none`. The
   wiki already exists and is linked from the site; it is treated as the
   community notice-board, with every page naming its canonical document.

## Verification

- `pnpm site:build` — 22 pages
- `pnpm a11y` — axe clean on every page (colour contrast excluded, as CI does)
- `node scripts/make-brand-assets.mjs --check` — no stale generated assets
- `pnpm test`, `pnpm typecheck`, `pnpm validate registry fixtures`

Rendered pages were not visually reviewed in a browser during this change.
