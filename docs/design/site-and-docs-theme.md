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

Both themes are first-class. The dark palette is the brand default and the
light palette is re-tuned (darker accents, lighter surfaces) rather than
inverted; until a reader chooses, the site follows the OS. Every
token is a `light-dark()` pair, and the header control switches between
`system`, `light` and `dark` by setting `data-theme` (which moves
`color-scheme` only) and storing the choice in `localStorage` under
`sg-theme`. With no attribute the page follows the OS, so the server-rendered
site still respects `prefers-color-scheme` with JavaScript disabled; the
control is hidden in that case. The first press flips what the reader is
looking at, the second pins the system scheme, and the third returns to
following the OS. `site/src/theme.json`'s `defaultTheme` is what an unset
reader gets.

## Graphics

| Asset | Source |
|---|---|
| `.github/assets/banner-{dark,light}.svg` | `node scripts/make-brand-assets.mjs` — SolidJS 2 signal graph with evidence nodes over layered ground |
| `.github/assets/npm.svg`, `site/public/assets/npm.svg` | same script — linked npm mark for `@solid-ground/cli` in the README, wiki and site header |
| `docs/assets/hero-constellation-{dark,light}.svg` | same script — site hero and fallback only; not used as a README diagram |
| `docs/assets/social-preview.svg` and `.png` | same script; the PNG is rasterised with headless Chrome |
| `docs/assets/logo.svg` | original mark, not generated |

The generator asserts WCAG contrast for foreground, muted text and both accents
against the background, and `node scripts/make-brand-assets.mjs --check` fails
when a committed asset is stale. The social preview is one image with no scheme
to follow, so it always uses the dark palette; `defaultTheme` describes the
site's default choice and no longer selects it. The Icons8 raster illustrations
(`hero-blocks.png`, `community-blocks.png`) were removed: they were a
third-party cube graphic whose colours could not follow the theme, and the guide
prefers generated, committed SVG for structural imagery. The constellation is
decorative and deliberately encodes no status, so it cannot go stale when the
dataset changes.

On the site itself the hero is `site/src/components/Constellation.astro`: the
same graph drawn inline so its strokes can use the theme tokens and carry
motion. The generated SVG files remain the canonical copies for the README,
the social preview and any page that cannot inline markup.

## Motion and effects

Intensity stays `medium`. The split follows the guide's rule of thumb
(§3.4): CSS first, `motion` only for state-driven sequences, no scroll
hijacking (`smoothScroll` remains `false`).

| Effect | Implementation | Why it fits |
|---|---|---|
| Ambient aurora | Three static radial gradients, painted once | The `soft-glow` motif behind all content, with no filter and no per-frame work (see Performance) |
| Reading progress | 2px gradient bar driven by `animation-timeline: scroll(root)` | Free, no JS, useful on long data pages |
| Section, card and table reveals | `animation-timeline: view()` with per-child `animation-range` | Content is visible when a browser lacks scroll timelines |
| Animated headings | Gradient rule under each `h2`, scaleX driven by `view()` | One consistent motif rather than per-page decoration |
| Gradient headline | A fixed two-stop linear sweep on `solid ground` | The one loud moment on the landing page; `forced-colors` falls back to text |
| Hero constellation | Inline SVG: one-time dash-draw and staggered node pop, then still; pointer parallax | The project's own subject, and the pointer lean is the only hero interaction |
| Card spotlight | Delegated `pointermove` writes `--mx`/`--my`; the glow is a CSS radial gradient | Cheap, pointer-transparent, absent on touch and reduced motion |
| Link and button sweeps | Gradient underline `background-size`; sheen on `.btn::after` | Hover feedback without a second styling system |
| Table choreography | One CSS keyframe restarted by a class toggle; 12ms stagger from `--i`, capped at 30 rows | State-driven feedback without a client animation library |
| Details disclosure | `interpolate-size: allow-keywords` + `::details-content` transition | Progressive; browsers without it simply snap open |
| Page transitions | Native cross-document `@view-transition` with named `brand-mark` and `gate-pill` groups | Header stays continuous between pages without a client router or JS |
| 404 flourish | Three CSS orbit rings around a glowing node | A small, on-brand end to the journey |

No animation library ships. `motion/mini` (3.9 KB gzip) was removed once the
filter fade became a single CSS keyframe, so the landing page now loads **0.0
KiB** of external script: the only client code is the layout's spotlight
listener and the page's own filter/parallax inline modules. There is no React
island and no hydration.

Two rules are deliberate:

1. **Reveals animate `translate`, not `transform`.** CSS animations outrank
   normal declarations, so animating `transform` with `fill: both` would cancel
   the cards' hover lift. Individual transform properties compose cleanly.
2. **Numbers are never animated.** A count-up that freezes on a throttled frame
   can render `0` where the evidence says `9`; on a readiness tracker that is a
   false claim. Stats are server-rendered and stay put.

Reduced motion is handled in both layers: the global CSS rule in `Base.astro`,
an explicit block in `fx.css` that stops the remaining infinite loops (the live
dot and the 404 rings), and `matchMedia` checks in the spotlight, parallax and
filter scripts. `prefers-reduced-data` hides the aurora. With JavaScript off,
every page still renders its full content and final values.

## Status labels

Statuses are drawn as chips: a 6 px dot, the word, a tint of one semantic hue
for the surface and a hairline of the same hue. The previous pills were
saturated fills (bright green, cornflower, amber, orange) with dark ink; at
table density they read as a second palette dropped onto the navy/teal
surfaces. The chip uses the guide's fixed status hues
(§7.2: success/warn/danger stay independent of the project accent) at 12% for
the fill and 34% for the border, with the ink mixed toward white in dark mode
and toward near-black in light mode so each theme keeps its own contrast.

The word is always present, so colour is never the only signal. Measured
ink-on-chip contrast in headless Chrome: 9.5–12.4:1 dark, 5.9–8.0:1 light, all
above AA. The emoji prefixes (check, test-tube, cone, stop, headstone) were
removed with the same change: they render per platform and could not follow
the theme. The header's gate pill follows the same rules, and the check tool's
result tables now use the same chips as the server-rendered pages.

## Performance

The 2026-12-07 review measured the landing page in system Chrome
(1280 × 900, wheel-scrolled, CDP `Performance` metrics) after a reader
reported the site felt slow and laggy. Every cost was decorative; the data
path was never the problem.

| Cost | Before | After |
|---|---|---|
| Idle frame rate | 32.5 fps (p95 66.7 ms, max 116.8 ms) | 60.5 fps (p95 16.7 ms, max 16.8 ms) |
| Scrolling frame rate | 13.3 fps (max frame 916.7 ms) | 54 fps (max 166 ms) |
| Idle main-thread task time | 114.6 ms per second | 69.6 ms per second |
| Landing external JS | 3.9 KB gzip (`motion/mini`) | 0.0 KB |
| Critical fonts preloaded | Inter + JetBrains Mono, 88 KB | Inter only, 48 KB (mono loads with `swap`) |

What was removed and why:

1. **Blurred, animated aurora.** Three 46–58vmax layers each carried
   `filter: blur(70px)`, `will-change: transform` and an infinite transform
   animation, so the blur was re-rasterised on every frame. The same glow is
   now three static radial gradients: gradients are already soft, so no filter
   is needed and nothing repaints.
2. **Sticky `backdrop-filter`.** The header re-blurred the content (and the
   moving aurora) beneath it on every scroll frame. It is now an opaque
   `--header-bg` navy tint at 94–96% alpha.
3. **Infinite SVG motion.** The constellation's orbit, float, halo pulse and
   ping loops kept the hero repainting forever. The dash-draw and node pop
   remain as one-time entrance animations; the pointer lean still works.
4. **Animated conic gradient.** A registered `@property` angle animated a
   conic gradient across the hero headline every frame; it is now a fixed
   linear sweep.
5. **Layout reads in `pointermove`.** The card spotlight and hero parallax
   called `getBoundingClientRect()` on every pointer move right after writing
   custom properties. Both now measure once on entry/resize and cache the rect.
6. **A library for one fade.** `motion/mini` animated the package-table filter
   fade; one CSS keyframe does it and the landing page ships no script.
7. **Mono preload.** The style guide asks for the primary font only; the mono
   face is used for code fragments, so it no longer competes for first bytes.
8. **Hero glow blur.** `.hero-art::before` still carried `filter: blur(6px)`
   around a radial gradient that is already soft. It was the last filter in the
   theme, and a filtered layer costs a separate raster pass; removing it
   changed nothing visually. See the throttled profile below.

Numbers are a single headless run per state on this host, so treat the
absolute frame rates as indicative and the before/after gap as the result.
`prefers-reduced-motion` still cancels what remains and `prefers-reduced-data`
hides the aurora entirely.

### Throttled phone profile

The pass above measures a fast desktop. The same page was then profiled at
375 × 812 with DPR 2 and Chrome's CPU throttled 4×, the closest stand-in for a
mid-range phone this workstation offers, with three fresh-context scroll passes
and a CDP trace of one of them.

| Measure (best of three passes) | Result |
|---|---|
| Frame rate | 60 fps, p50 16.7 ms, p95 16.8 ms, no frame over 50 ms |
| Frames below 20 fps | none |
| Main-thread task time | ~0.3 s per 2.2 s of continuous scrolling (scroll window only) |
| Traced GPU task time | 166 ms per 1.5 s of scrolling (was 246–282 ms) |
| Traced paint time | 164 ms per 1.5 s, always the full viewport |

The trace is worth reading for what it rules out. Hiding the constellation SVG
cut traced main-thread task time from ~1.1 s to ~0.37 s and paint from ~170 ms
to ~37 ms, which makes the hero the most expensive thing on the page. But
nothing about containment fixed it: `contain: paint`, `will-change: transform`
and `content-visibility: auto` on the stage all traced within noise of the
baseline, and `contain: paint` would clip the parallax lean. The reason is the
method: stepping the scroll with `window.scrollBy` puts Chrome on its
main-thread scroll path, which repaints the document every frame regardless of
layering. A wheel gesture takes a composited path instead; what that actually
saves, and what it does not, is measured in headed Chrome below. A wheel-driven
trace in mobile emulation was not
usable — the emulated touch context dropped most wheel events, and the passes
moved 157–480 px — so no claim is made from it beyond that.

The one cost that survived every method was the hero glow filter, which is item
8 above: removing it cut traced GPU task time from ~280 ms to ~166 ms per 1.5 s
and the best sample's total task time (load, settle and scroll) from ~1.9 s to
~1.6 s. Nothing else was
changed for phones; the layout already reflows to one column at 820 px and the
tables stack. `prefers-reduced-motion` and `prefers-reduced-data` behave as they
do on desktop.

The same probe on the data pages found nothing to fix. With the viewport
actually pinned at 375 px (see below) and the staged hero draw waited out, the
packages index, a package detail page, health, changes, check, methodology and
needs-help all hold 60 fps in their best round with p95 16.7–16.8 ms and a
slowest frame of 16.8 ms, spending 0.15–0.28 s of main-thread task per 2.2 s of
scrolling. The landing page is the outlier in continuous work, at 0.31 s, and
its 133 style recalcs in that window — every other page records zero — are the
live pill's infinite pulse, which Blink runs on the main thread one style
recalc per frame even though its keyframes only name `opacity` and `scale`.
Disabling the pulse in a test run drops the count to zero, but the occasional
33–166 ms frame remained, on a different page in different rounds; on this host
that is the runner, not a page. So the landing page has one small, continuous
cost while it scrolls, not the 50–150 ms frame in every round an earlier run
reported. That earlier figure came from this probe before its viewport was
pinned: Playwright ignores unknown context keys, so `{ width, height }` fell
back to 1280 × 720 and the run measured the desktop layout while printing phone
dimensions. The script now passes `viewport`, asserts the measured width and
prints it on every row.

`pnpm run pace:throttled` reproduces the profile for any page. It takes a base
URL and any number of paths (`pnpm run pace:throttled http://127.0.0.1:4321
/packages/`), measures each path once per round in a fresh context, and reports
the measured width, the frame and main-thread numbers for the scroll window
alone, the best sample per path, and the first/last-round drift, so a host that
slows down mid-run is visible instead of being read as page cost. It waits
`SETTLE` ms (3.8 s by default) for the staged hero draw before sampling, and
refuses a run whose measured width is not the requested one. It reports rather
than grades, for the same reason the budget does not throttle: on a throttled
run the runner is the variable. Like the headed run it serves nothing itself.

### What a scroll repaints

The pace budget steps the scroll from script, so it matters whether a scroll
repaints the page or merely moves it. A trace of the package detail page at
375 × 812 while the budget's own `window.scrollBy` loop ran recorded no paint
invalidations at all; the scroll only issued `ScrollLayer` and `Commit` work,
so the scroller is composited and the scrolling contents are not re-rasterised.
The same trace driven by synthesized wheel input painted the whole document on
every step (`#document`, 1280 × 4813 at desktop size, `layerId: 0`), and it did
so on `/` and `/packages/` as well, so that is the headless input path rather
than a cost of the detail page. Hiding the two fixed decorative layers, the
aurora and the grain, changed neither the paint count nor the paint time, so
neither is re-rasterised per scroll frame.

One continuous paint did remain, on the landing page only: the live pill's
`box-shadow` pulse in `fx.css`. It added about 90 paint events per 1.5 s of idle
time (270 against 180 with the pulse disabled), at roughly 40 ms of paint either
way. That pulse now animates `opacity` and `scale` on the dot instead, both of
which the compositor owns, and an idle trace records the same 180 paint events
as with the pulse disabled. It is a deliberate live-data indicator rather than
decoration, `prefers-reduced-motion` still cancels it, and the idle pass of the
pace budget now watches for the regression.

### The first wheel pass

Three consecutive wheel passes were traced on each page without reloading in
between. The packages index paints nothing on any of them. The package detail
page paints eight events on the first and two on each later pass. The landing
page paints 272 events (51 ms of main-thread paint) on the first pass and
nothing at all on the second and third. So the landing page's paint is not
per-frame work: it is the one-time raster of the document, and almost all of it
is the hero. Hiding `.hero-art` cut the first pass from ~272 paint events and
51 ms of paint to ~45 and 8 ms.

That cost is real to a reader because it lands in the opening moments of the
first scroll, so the hero now carries its own layer
(`.hero-art { will-change: transform }`). The recording does not move — the
document still records the SVG once — but the raster goes to a dedicated layer
instead of the document tile, so the scroll never re-rasterises it with the
rest of the page. Three interleaved repeats per size, before and after:

| Size | Traced GPU, first pass | Slowest first-pass frame |
|---|---|---|
| desktop | 119–133 ms → 85–98 ms | 32.6–33.3 ms → 20.5–20.8 ms (one rep 49.3) |
| phone (DPR 2) | 216–252 ms → 153–175 ms | 33.0–49.5 ms → 21.7–23.4 ms (one rep 33.4) |

The hero already translates under the pointer, so a transform layer is the
representation it wanted, and it is 420 px wide at most. Visual baselines are
unchanged: the geometry is identical, only the raster target moves.

### Headed Chrome with a real GPU

Scripted scrolling puts Chrome on its main-thread path, so the budget says
nothing about what a wheel gesture costs a reader. The same pages were measured
in headed Chrome on this workstation, driven by 30 wheel notches of 120 px at a
53 ms cadence for 1.6 s, with one warm-up pass discarded and three rounds of
three passes per page and size. CDP `SystemInfo.getInfo` reported hardware
compositing through ANGLE's Metal backend on an Intel HD 630, so this is the
real compositor path and not a software fallback.

| Page | Size | Warm frame interval | Frames over 20 ms |
|---|---|---|---|
| `/` | desktop | p95 17.4–17.8 ms, max 17.5–19.3 ms | none, one round dipped to p95 33.6 ms |
| `/packages/` | desktop | p95 17.7–18.8 ms, max 21–37 ms | 2–3 per pass |
| package detail | desktop | p95 17.7–18.6 ms, max 20.6–22.8 ms | 1–3 per pass |
| `/` | phone | p95 17.6–17.8 ms, max 17.7–17.9 ms | none once warm; earlier passes lost one 116–170 ms frame |
| `/packages/` | phone | p95 17.5–17.7 ms early, 20.3–21.7 ms late | 0 early, 6–8 late |
| package detail | phone | p95 19.5–21.2 ms, max 21–24 ms | 3–8 per pass |

Three things are worth recording. That table is the pre-promotion run;
rerunning with `pnpm run pace:headed` after the hero moved to its own layer
measured warm p95 at 18.3–20.8 ms on desktop and 17.9–22 ms on phone, a slowest
warm frame of 32.6 ms, and a first pass of 21.3–25.7 ms on every page.

That table also looked like a late-run phone slowdown: its last phone rows read
p95 17.6 → 21 ms while desktop held steady, which was credited to the
integrated GPU. It does not reproduce. Five minutes of headed Chrome
alternating a cheap prose page and the packages index at phone size, with the
packages index at desktop size as a control, stayed flat: phone p95 was 19–21 ms
in the first cycle and in the last, desktop 18–20 ms, the cheap page cost the
same as the packages index, and 75 s of idle changed nothing. The earlier split
was pass-to-pass variance, not a trend — a phone pass alternates between holding
60 fps and sitting just under it, and the 17.6 ms samples were the minority, not
the early ones. Phone rows do run about 1.5 ms slower at p95 than desktop on
every page, but that is the pass, not the device: the 375 px one-column layout is
3.7–3.8k px tall against 2.5–2.8k px at desktop, so a 30-notch (3600 px) pass
scrolls nearly all of it on a phone and runs out of page about halfway through
on desktop. An interleaved probe ruled out raster pixels as the cause — 1280 px
at DPR 2 measured the same as DPR 1 — and a cheap prose page shows the same gap.
And the paint
recorded while the wheel turns belongs to the first pass only: after it the
landing page paints nothing (see [The first wheel pass](#the-first-wheel-pass)),
so the composited path leaves a warm page untouched.

`pnpm run pace:headed` reproduces this run. It serves nothing itself, so build
the site and start `astro preview` first; it prints the GPU it found so a
software fallback is visible, prints the first pass separately from the warm
rounds, and needs a headed Chrome because the input path is the whole point.
`pnpm run pace:throttled` is its throttled counterpart; see
[Throttled phone profile](#throttled-phone-profile).

## Deviations from the guide

1. **Astro without Starlight.** The site is already Astro 7 with eight
   hand-built, data-driven pages and a Vitest suite that asserts rendered
   markup. Starlight would replace that routing and add a docs shell this
   project does not need — its documentation is the README, the wiki and
   `docs/`. The guide permits keeping an existing framework with a written
   reason (section 2.1); tokens, motion, accessibility and performance rules
   from sections 6–14 are applied in `site/src/layouts/Base.astro`.
2. **No WebGL Stage.** The `graph` hero is an inline SVG with CSS motion and
   pointer parallax rather than a Three.js scene. The page's real interactive
   moment is the filterable package table; adding Three.js would exceed the
   landing JS budget (section 12.1) for a decorative gain.
3. **Palette in hex, not OKLCH.** SVG renderers do not reliably parse `oklch()`,
   and the same palette has to feed the banner and social preview. Contrast is
   asserted by the generator instead.
4. **Wiki kept, not removed.** The guide defaults `repoDocs.wiki` to `none`. The
   wiki already exists and is linked from the site; it is treated as the
   community notice-board, with every page naming its canonical document.

## Automated checks

| Check | Command | What it covers |
|---|---|---|
| Types and data | `pnpm typecheck`, `pnpm test`, `pnpm validate registry fixtures` | Source, Vitest suite, schema validation |
| Scoped axe | `pnpm a11y` | WCAG A/AA on all 22 built pages, colour contrast excluded |
| Browser checks | `pnpm test:e2e` | No-JS content, reduced motion, both colour schemes, prose contrast, compositor-only infinite motion |
| Frame pacing | `pnpm test:pace` | Frame samples while scrolling and while idle on the landing page, the packages index and a package detail page at 1280 × 900 and 375 × 812 (DPR 2), three passes each, graded on the best |
| Links | `pnpm links` | Internal files and in-page fragments across all 22 pages, base-aware |
| Links (outbound) | `pnpm links:external` | GitHub, npm and docs URLs, nightly at 06:20 UTC, tracked on one issue |
| Asset budget | `pnpm size` | Gzip bytes of the landing page's JS and CSS and the JSON API payloads |
| Budgets (build) | `pnpm lighthouse` | Mobile Lighthouse, 8 pages × 2 runs |
| Budgets (live) | `pnpm lighthouse:live` | The deployed Pages URLs, nightly at 06:50 UTC |
| Visuals | `pnpm test:visual` | Landing and package detail at 375/768/1280 px, packages and health at 768/1280 px, the 404 at 375 px, both schemes |
| Brand assets | `node scripts/make-brand-assets.mjs --check` | Generated images are current |

`playwright.config.ts` serves `site/dist` with Astro's preview server and
`channel: "chrome"`, so CI installs no browser download. The `checks` project
asserts rendered text and computed styles; the separate `visual` project owns
the committed screenshots, which are compared only on Linux because pixel
snapshots depend on the host font rasteriser.

`e2e/compositor-motion.spec.ts` reads the resolved keyframes from CSSOM for
every animation that repeats forever and fails if any of them touches a
property outside `opacity`, `translate`, `rotate`, `scale`, `transform` and
`filter`. A finite animation may paint a few frames — the constellation's dash
draw does — but an infinite one that paints burns the main thread for as long
as the page is open. The live dot's old `box-shadow` pulse is exactly the
regression that guard catches, and it is asserted through the computed style of
`.pill.live::before` so a rename cannot make the check vacuous. The guard
checks which properties the keyframes name, not whether Blink actually
composited the animation: the current pulse passes it and still traces as one
style recalculation per frame while the page scrolls.

Regenerating those baselines takes `--update-snapshots=all`, not the plain
flag. The visual test tolerates a 1% pixel diff, so a change that moves a few
chips passes against the old image and Playwright never writes a new capture;
that is what happened on the 2026-12-07 status-chip change, where the
dispatched workflow uploaded baselines that were byte-identical to the previous
ones. `visual-baselines.yml` now passes `=all`, which always writes the actual
screenshot.

`e2e/frame-pacing.spec.ts` is the budget for the thing Lighthouse cannot see:
the interval between animation frames while the page scrolls. It runs in its
own Playwright project (`pace`) with one worker, because sampling frames beside
other tests grades the runner rather than the page. Three passes step each page
— the landing page, `/packages/` and the richest package detail page — at two
sizes, the 1280 × 900 desktop reading layout and 375 × 812 at DPR 2 for phones,
for 1.6 s each. The best pass per page and size is graded on the
95th-percentile frame interval (≤ 66 ms) and the slowest frame (≤ 400 ms); the
test also refuses a pass that scrolled less than 800 px or sampled fewer than
30 frames, so a page that never moved cannot look smooth. The phone pass is a
width check, not the throttled hardware profile above: CPU throttling in the
budget would grade the runner instead of the page. Each page is sampled a second
time with no input at all, because decoration that burns the main thread while
nobody touches the page is invisible to a scroll-only budget; the idle pass
grades the same p95 and slowest-frame budgets and refuses a sample where
`requestAnimationFrame` stopped ticking. The budget is a gross-regression guard,
not a benchmark: a healthy page measures 60 fps with a 16.8 ms p95 and no missed
frame, while the pre-fix decoration scrolled at 13 fps with a 916 ms frame.
Best-of-three absorbs the occasional frame a shared runner loses to its
scheduler.

`lighthouserc.json` holds the budgets. They follow the guide's section 12.1
mobile profile: landing performance ≥ 90, docs pages ≥ 95, accessibility ≥ 95
everywhere, best practices and SEO ≥ 90, LCP ≤ 2.5 s, CLS ≤ 0.05 and 250 KB
total bytes. The 2026-12-07 run after the performance pass scored 100 for
performance and accessibility on all 8 pages (best practices and SEO also
100), LCP 0.75–0.78 s, CLS 0.000 and 59–104 KiB, so every page passes with
headroom.
Two runs per page with optimistic aggregation keep a noisy runner from
failing a budget that the page meets.

Two real defects surfaced while wiring these checks and were fixed:

1. The ambient aurora kept drifting for readers who ask for reduced motion.
   `.fx-aurora .a` (two classes) outranked `.fx-aurora span`, so the
   reduced-motion override never applied to the blobs; the override now names
   `.a`, `.b` and `.c` explicitly.
2. `/check/` went from `h1` straight to an `h3` result heading (accessibility
   98 until fixed). Lighthouse's `heading-order` audit reports it, but it
   carries the `best-practice` tag and so is outside the WCAG-tagged axe run.
   The heading is now an `h2` with the in-card `card-title` scale.

CI then caught a layout shift the local machine did not reproduce: on the
runner's Linux fallback, `/changes/` reflowed when the brand face swapped in
(CLS 0.12 against a 0.05 budget, always in the visible table). The two latin
variable fonts are now preloaded, and the stacks name metric-matched fallback
faces (`Inter Fallback`, `JetBrains Mono Fallback`) whose `size-adjust` and
ascent/descent overrides follow the real fonts. A probe with the font requests
blocked measures the fallback and brand layouts within 1 px of each other,
which is what keeps the swap from moving the table.

## Link checking

`scripts/links.ts` reads every built page with jsdom and resolves each
`a`/`link`/`script`/`img`/`source` target against `site/dist`. Root-relative
URLs have `SITE_BASE` stripped first, so the same check passes for the local
`/` build and the `/SolidGround` deploy; query strings and fragments are
handled, and an in-page `id` that no longer exists fails as loudly as a missing
file. It does not fetch external URLs — that is the nightly's job — so a slow
network cannot make the gate flaky. Deliberately breaking one href and one
anchor makes it exit non-zero for both, which is how the gate was verified.

`scripts/links-external.ts` covers the other direction. It extracts every
outbound `a[href]` from the built pages — including links the dataset renders,
not only the ones written in templates — and fetches each one on a scheduled
workflow (`links-external.yml`, 06:20 UTC). Requests are HEAD first and GET
when a host refuses HEAD; timeouts and DNS failures get one retry. npm's website
answers 403 to non-browser clients, so 403 and 429 are reported as unverified
rather than broken, and the run fails only on a status that means the target is
gone. The check prints its total and a progress line every ten URLs, so a
scheduled run that takes 15 minutes is visible in the Actions log instead of
silent. The check is scheduled rather than attached to pull requests because a
third party's outage should not fail an unrelated change.

The scheduled run adds `--issue`, which gives a broken link a durable home. It
creates one issue titled `links: the outbound link check is failing`, with a
table of the URL, the result and the pages that link to it, or updates that
issue when the failing set changes, and closes it on the first clean run. The
body carries a signature of the failures, so a state the issue already records
leaves the run green instead of turning the nightly red every day; a newly
broken link (or a closed issue) is the only thing that fails the run. Running
`pnpm links:external` by hand still exits non-zero on a broken link and never
touches GitHub.

## Live budgets

`lighthouserc.live.json` points the same section 12.1 budgets at the eight
deployed URLs, one run each. A scheduled workflow (`lighthouse-live.yml`, 06:50
UTC, after Verify, live API and Canary) measures what readers actually get —
the project base, the `data`-branch dataset and GitHub's CDN — and keeps the
HTML reports as a workflow artifact. The first run against the live site scored
100 for performance, accessibility, best practices and SEO on all eight pages,
with LCP 0.8–1.6 s and CLS 0.

## Visual baselines

`e2e/visual.spec.ts` captures the landing page and a package detail page
(`@astrojs/solid-js`, the record with the most evidence rows) at 375, 768 and
1280 px, the packages and health pages at 768 and 1280 px, and the 404 at
375 px, in dark and light. Reduced motion and disabled animations mean only
layout and palette are compared. The two data pages are not captured at 375 px
because their tables stack rather than change shape there and the landing
baseline already covers the phone shell. The package detail page is captured at
all three widths: its evidence grid is the densest reading surface on the site,
and the tablet range is where its two-column cards are most likely to squeeze.
Baselines live in `e2e/visual.spec.ts-snapshots/`, named with the project and
platform (`…-visual-linux.png`) — 22 in total.

They are compared on the Linux CI runner with Playwright's bundled Chromium,
because glyph rasterisation differs between platforms; `ignoreSnapshots` is set
when the host is not Linux, so a macOS run does not fail on a baseline that was
never generated there. After a deliberate UI change, dispatch the **Visual
baselines** workflow on the branch, download the `visual-baselines` artifact and
commit its files (an artifact of `e2e/visual.spec.ts-snapshots/`). The
comparison allows a 1% pixel ratio and a 0.2 per-pixel
threshold, which absorbs antialiasing without hiding a real layout change.

## Asset budgets

`scripts/size.ts` reads the built `index.html` and gzips the script and
stylesheet files the page itself references, which is what a visitor downloads
(with the section 12.1 budget of 150 KB JS and 50 KB CSS). It counts
`<link rel="modulepreload">` chunks as JS so a shared bundle cannot slip past
the budget by being referenced indirectly. The landing page currently ships
3.7 KB gzip of JS (the `motion/mini` module) and 8.9 KB gzip of CSS; the run
prints each file's gzip and raw size, and `pnpm run size` is part of the local
`ci` chain and the CI workflow.

The same run measures every JSON endpoint under `api/v1`: 25 KB gzip per
endpoint so one record cannot grow into an unusable response, and 150 KB gzip
for the tree so the dataset cannot bloat without a visible decision. The 23
endpoints currently total 15.7 KB gzip, the largest being a package record at
1.7 KB, so both ceilings have wide headroom while still moving with the data.

## Light-theme review

Reviewed in headless Chrome (`--blink-settings=preferredColorScheme=1`) at
1200 px on the landing page, packages, health, check, methodology and 404.
Both themes are first-class: light prose is dark on `#f7f9ff`, the gate badge
uses the light amber palette, and the status pills stay readable. One fix came
out of the review: the 404 orbit rings used `--line`, which is nearly the page
colour in light mode, so they are now tinted with the accents. Dark mode is
otherwise unchanged.

## Verification

- `pnpm site:build` — 22 pages
- `pnpm a11y` — axe clean on every page (colour contrast excluded; the theme
  check covers prose contrast in both schemes)
- `pnpm test:e2e` — 8 browser checks green (no JS, reduced motion, dark/light)
- `pnpm test:pace` — six samples green (three pages at 1280 × 900 and at
  375 × 812), 60 fps while scrolling, p95 16.7–16.8 ms, slowest frame 16.8 ms
  except one 50 ms outlier on the phone landing page pass (budgets 66 ms and
  400 ms)
- `pnpm links` — 365 internal links resolve across 22 pages
- `pnpm links:external` — outbound links resolve (npm reported as unverified);
  `--issue` verified against a stubbed `gh` for create, update and close
- `pnpm size` — landing JS 0.0 KB gzip / 150 KB, CSS 8.6 KB gzip / 50 KB;
  23 JSON endpoints 15.7 KB gzip total, largest 1.7 KB (budgets 25 KB / 150 KB)
- `pnpm lighthouse` — all budgets pass
- `pnpm lighthouse:live` — all budgets pass against the deployed site
- `pnpm test:visual` — 22 baselines (home and package detail × 6 each, packages and health × 4 each, 404 × 2) compared on Linux
- `node scripts/make-brand-assets.mjs --check` — no stale generated assets
- `pnpm test`, `pnpm typecheck`, `pnpm validate registry fixtures`
- Landing scripts: none (0.0 KiB); the two inline modules are the spotlight and the filters
- Status chips measured 9.5–12.4:1 (dark) and 5.9–8.0:1 (light) ink-on-chip
- Rendered in headless Chrome and inspected at 1200px and 500px: home, health,
  packages and 404, plus the light-theme pass above. The 500px width is
  Chrome's headless minimum, so the sub-500 layout was not visually reviewed;
  the CSS breakpoints are unchanged.
