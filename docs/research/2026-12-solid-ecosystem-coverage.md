# Solid ecosystem coverage: what the registry is missing

**Question (2026-12-11):** the registry tracks 14 packages. Are there more
SolidJS libraries that could be tracked?

**Answer: yes, at least 91 more usable packages from the official Solid
ecosystem page alone.** That page currently lists 156 projects. 130 of them link
to GitHub or npm, and 96 of those resolve to an npm package that declares
`solid-js` or `@solidjs/*` and is not one of the 14 files in
`registry/packages/`. Five of the 96 are superseded names (see "Do not add"),
leaving 91. Of those, 37 have at least 500 weekly npm downloads and seven have
at least 100,000.

The registry also misses part of the TanStack Solid suite: `@tanstack/solid-query`
and `@tanstack/solid-virtual` are tracked, but `@tanstack/solid-router`,
`@tanstack/solid-start`, `@tanstack/solid-table`, `@tanstack/solid-form` and
`@tanstack/solid-db` are not.

> **Update (2026-12-13):** all five are now tracked. `@tanstack/solid-table`
> was already a page project; the other four were added as npm-only entries and
> listed in the catalog's `UNLISTED` allowlist. See Task 8 of the coverage plan.

## How this was measured

| Source | Read on 2026-12-11 | Used for |
|---|---|---|
| `registry/packages/*.yml` | 14 files | The baseline: one YAML file per tracked package. |
| [solidjs.com/ecosystem](https://www.solidjs.com/ecosystem/) | Page reports 156 results: Primitives 22, Routers 4, Data 24, Data Visualization 5, UI 88, Plugins 37, Starters 8, Build Utilities 20, Add Ons 25, Testing 3 | The official, curated scope of the ecosystem. |
| [npm search API](https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md) | The eight queries in [`rules/discovery.yml`](../../rules/discovery.yml), first 500 results each | Packages the official page does not list. |
| [npm packuments](https://registry.npmjs.org/) | Abbreviated packument per candidate | `dependencies` and `peerDependencies` on `solid-js` / `@solidjs/*`, latest version. |
| [npm downloads API](https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md) | `last-week`, 2026-12-03 to 2026-12-09 | Adoption context only, never a status. |

Method details and limits:

- The ecosystem page was rendered in headless Chrome and scrolled until no new
  cards appeared; 130 unique GitHub or npm links were captured. Cards that link
  to their own site (Kobalte's does) are not in that 130, so the page's own 156
  is the authoritative count.
- A candidate counts as a Solid package only when its latest version declares
  `solid-js` or a `@solidjs/*` package in `dependencies` or `peerDependencies`.
  This is discovery-level evidence (`D` in [`docs/METHODOLOGY.md`](../METHODOLOGY.md)),
  not a scan result. No status is claimed here.
- Names already in `registry/packages/` were removed. Old package names whose
  successor is already tracked were also removed from the candidates (see
  "Do not add" below).
- Npm search is noisy: its 2,618 unique names produced 1,546 untracked hits with
  at least 500 weekly downloads, but of the 220 most downloaded names not
  already on the official page, only 15 declared a Solid dependency. Most of that tail is packages that merely mention
  Solid in a keyword or description, which is why the dependency check, not the
  search ranking, decides.

## Recommended additions

These span every category the registry currently leaves empty (`state`, `forms`,
`styling`, `devtools`) and the categories where the most-used packages are
missing. "Weekly" is npm downloads for 2026-12-03..09; "declares" is the latest
version's own range, which the pipeline must still verify.

| Package | Category | Weekly | Latest | Declares | Why it is worth tracking |
|---|---|---:|---|---|---|
| [`solid-transition-group`](https://www.npmjs.com/package/solid-transition-group) | ui-components | 7,052,672 | 0.3.0 | `solid-js ^1.6.12` | The most-downloaded untracked library, and its peer range excludes Solid 2. |
| [`solid-use`](https://www.npmjs.com/package/solid-use) | primitives | 520,413 | 1.0.0 | `solid-js ^2.0.0` | A collection of SolidJS utilities; already declares Solid 2. |
| [`terracotta`](https://www.npmjs.com/package/terracotta) | ui-components | 515,974 | 2.0.1 | `solid-js ^2.0.0` | Headless UI primitives that already target Solid 2. |
| [`@thisbeyond/solid-dnd`](https://www.npmjs.com/package/@thisbeyond/solid-dnd) | ui-components | 344,567 | 0.7.5 | `solid-js ^1.5` | The drag-and-drop toolkit the ecosystem page lists as `solid-dnd`. |
| [`solid-floating-ui`](https://www.npmjs.com/package/solid-floating-ui) | ui-components | 315,396 | 2.0.0 | `solid-js ^2.0.0` | Solid bindings for Floating UI; declares Solid 2. |
| [`@tanstack/solid-router`](https://www.npmjs.com/package/@tanstack/solid-router) | routing | 274,585 | 1.170.44 | `solid-js ^1.9.10` | The largest untracked router after `@solidjs/router`. |
| [`@tanstack/solid-start`](https://www.npmjs.com/package/@tanstack/solid-start) | meta-frameworks | 170,806 | 1.170.1 | `solid-js >=1.0.0` | TanStack's Solid meta-framework; the registry only has `@solidjs/start`. |
| [`esbuild-plugin-solid`](https://www.npmjs.com/package/esbuild-plugin-solid) | build-tools | 160,763 | 0.6.0 | `solid-js >= 1.0` | The esbuild path, alongside the tracked Vite and Astro integrations. |
| [`@ark-ui/solid`](https://www.npmjs.com/package/@ark-ui/solid) | ui-components | 123,487 | 5.40.3 | `solid-js >=1.6.0` | A headless component library with a large component set. |
| [`@tanstack/solid-table`](https://www.npmjs.com/package/@tanstack/solid-table) | ui-components | 91,067 | 9.3.1 | `solid-js >=1.3` | Headless table and data-grid logic; no table library is tracked. |
| [`solid-devtools`](https://www.npmjs.com/package/solid-devtools) | devtools | 83,332 | 0.34.5 | `solid-js ^1.9.0` | The runtime for the Solid Devtools extension; `devtools` has no entries. |
| [`@tanstack/solid-form`](https://www.npmjs.com/package/@tanstack/solid-form) | forms | 56,902 | 1.33.6 | `solid-js ^1.9.9` | The most-downloaded untracked form library; `forms` has no entries. |
| [`solid-icons`](https://www.npmjs.com/package/solid-icons) | ui-components | 36,804 | 2.0.0 | `solid-js >=1.7.0 \|\| ^2.0.0` | The icon set the ecosystem page highlights; declares Solid 2. |
| [`@tanstack/solid-db`](https://www.npmjs.com/package/@tanstack/solid-db) | data-fetching | 23,238 | 1.0.0-rc.1.8 | `solid-js ^1.9.0` | Local-first sync primitives; fills the data layer beyond query and virtual. |
| [`solid-color`](https://www.npmjs.com/package/solid-color) | ui-components | 19,488 | 0.2.0 | `solid-js ^1.0.0 \|\| ^2.0.0` | Colour picker components; already dual-support. |
| [`@solidjs/element`](https://www.npmjs.com/package/@solidjs/element) | other | 15,392 | 2.0.2 | `solid-js ^2.0.4` | The official custom-elements wrapper; the page still lists the older `solid-element` name. |
| [`solid-styled-components`](https://www.npmjs.com/package/solid-styled-components) | styling | 15,087 | 0.28.5 | `solid-js ^1.4.4` | The most-downloaded untracked CSS-in-JS package; `styling` has no entries. |
| [`@rnwonder/solid-date-picker`](https://www.npmjs.com/package/@rnwonder/solid-date-picker) | forms | 11,286 | 2.0.3 | `solid-js ^2.0.0` | A Solid 2 date picker, and a second `forms` candidate. |
| [`solid-zustand`](https://www.npmjs.com/package/solid-zustand) | state | 6,678 | 2.0.0 | `solid-js ^1.6.0` | A Zustand-style store; `state` has no entries. |
| [`solid-tiptap`](https://www.npmjs.com/package/solid-tiptap) | ui-components | 5,769 | 1.0.0 | `solid-js ^2.0.0` | Rich-text editor bindings that already target Solid 2. |

A sensible first batch is the 20 above. Adding `solid-transition-group` and
`@tanstack/solid-router` first would answer the two most common "does it work
with Solid 2?" questions that the site currently cannot.

## Everything else found on the official page

These 40 are the untracked npm packages from the official ecosystem page with
at least 500 weekly downloads, ordered by downloads. The other 56 resolved
packages below 500 downloads are listed after the table.

| Package | Page category | Weekly | Latest | Declares |
|---|---|---:|---|---|
| `@solid-primitives/rootless` | Primitives | 10,210,202 | 2.0.0 | `solid-js ^2.0.0` |
| `solid-transition-group` | Add Ons | 7,052,672 | 0.3.0 | `solid-js ^1.6.12` |
| `solid-refresh` | Plugins | 1,796,803 | 0.7.8 | `solid-js ^1.3` |
| `terracotta` | UI | 515,974 | 2.0.1 | `solid-js ^2.0.0` |
| `@thisbeyond/solid-dnd` | Primitives | 344,567 | 0.7.5 | `solid-js ^1.5` |
| `esbuild-plugin-solid` | Build Utilities | 160,763 | 0.6.0 | `solid-js >= 1.0` |
| `@ark-ui/solid` | UI | 123,487 | 5.40.3 | `solid-js >=1.6.0` |
| `solid-element` | Routers | 113,129 | 1.9.2 | `solid-js ^1.9.14` |
| `solid-icons` | UI | 36,804 | 2.0.0 | `solid-js >=1.7.0 \|\| ^2.0.0` |
| `solid-color` | UI | 19,488 | 0.2.0 | `solid-js ^1.0.0 \|\| ^2.0.0` |
| `solid-chartjs` | Data Visualization | 18,881 | 1.3.11 | `solid-js ^1.7.5` |
| `solid-styled-components` | Add Ons | 15,087 | 0.28.5 | `solid-js ^1.4.4` |
| `solid-apexcharts` | Data Visualization | 14,489 | 0.6.0 | `solid-js ^1.6.0` |
| `solid-mdx` | Build Utilities | 13,208 | 0.0.7 | `solid-js ^1.2.6` |
| `@rnwonder/solid-date-picker` | UI | 11,286 | 2.0.3 | `solid-js ^2.0.0` |
| `solid-custom-scrollbars` | UI | 9,660 | 0.1.7 | `solid-js ^1.4.1` |
| `solid-markdown` | UI | 8,678 | 2.1.1 | `solid-js ^1.6.0` |
| `solid-zustand` | Data | 6,678 | 2.0.0 | `solid-js ^1.6.0` |
| `@thisbeyond/solid-select` | UI | 6,044 | 0.16.0 | `solid-js ^1.8` |
| `solid-tiptap` | UI | 5,769 | 1.0.0 | `solid-js ^2.0.0` |
| `@pdfslick/solid` | Starters | 5,438 | 4.0.3 | `solid-js >=1.5.0` |
| `solid-jsx` | Build Utilities | 4,225 | 1.1.4 | `solid-js >=1.4.0` |
| `@tsparticles/solid` | UI | 4,026 | 4.6.0 | `solid-js >=1.0.0` |
| `solid-confetti-explosion` | UI | 3,814 | 1.1.8 | `solid-js ^1.6.9` |
| `solid-heroicons` | UI | 3,612 | 3.2.4 | `solid-js >= ^1.2.5` |
| `@motionone/solid` | UI | 2,979 | 10.16.4 | `solid-js ^1.5.0` |
| `solid-testing-library` | Testing | 2,728 | 0.5.1 | `solid-js >=1.0.0` |
| `solid-start` | Add Ons | 2,625 | 0.3.11 | `solid-js ^1.8.4` |
| `solid-slider` | UI | 2,614 | 2.0.0 | `solid-js ^2.0.1` |
| `phosphor-solid` | UI | 2,613 | 1.1.5 | `solid-js ^1.2.4` |
| `solid-hcaptcha` | Plugins | 2,611 | 1.1.0 | `solid-js ^1.6.0 \|\| ^1.7.0 \|\| ^1.8.0 \|\| ^1.9.0` |
| `solid-dnd-directive` | UI | 2,494 | 0.2.0 | `solid-js ^1.0.0` |
| `@minht11/solid-virtual-container` | UI | 2,415 | 0.2.1 | `solid-js >= 1.0.0` |
| `solid-map-gl` | UI | 1,301 | 2.3.16 | `solid-js ^1.8.0 <2.0.0` |
| `solid-styled-jsx` | Routers | 1,192 | 0.27.1 | `solid-js ^1.0.0` |
| `@comvi/solid` | Data | 939 | 0.7.1 | `solid-js ^1.8.0` |
| `classy-solid` | Data | 717 | 0.5.2 | `solid-js ^1.3.13` |
| `solid-services` | Data | 683 | 4.3.2 | `solid-js ^1.0.0` |
| `solid-firebase` | Data | 571 | 0.3.0 | `solid-js >=1.6.0` |
| `solid-simple-popover` | Primitives | 566 | 3.0.0 | `solid-js ^1.8` |

The remaining 56 resolved packages, each below 500 weekly downloads:
`@urql/solid`, `vite-solid-svg`, `solid-popper`, `effector-solid`,
`solid-monaco`, `lexical-solid`, `solid-mason`, `@piying/view-solid`,
`solid-formlet`, `tinymce-solid`, `@srsholmes/solid-code-input`, `solid-flow`,
`solid-fontawesome`, `echarts-solid`, `@klass/solid`,
`@wundergraph/solid-query`, `solid-textarea-autosize`, `solid-form-handler`,
`solid-meta`, `solid-i18n`, `solid-resizable-panels`, `@felte/reporter-solid`,
`solid-compose`, `@thednp/solid-color-picker`, `solid-maplibre`,
`solid-undo-redo`, `solid-marked`, `uplot-solid`, `solid-marquee`,
`@sect/solid-hiding-header`, `react-solid-state`, `solid-social`,
`solid-theme-provider`, `babel-plugin-solid-labels`,
`@digichanges/solid-multiselect`, `babel-plugin-solid-undestructure`,
`@better-captcha/solidjs`, `solid-imask`, `@gotipe/solid`, `tiptap-solid`,
`solid-js-form`, `solid-router`, `solid-algo-wallets`, `solid-simple-datepicker`,
`@stitchapi/solid`, `solid-orbit`, `solid-swr`, `@gapu/formix`, `solid-uppy`,
`@digichanges/solid-wizard`, `@gapu/solid-query`, `emotion-solid`,
`solid-giphy`, `solid-spotify-embed`, `solid-dzone`, `solid-feather-icon`.

## Npm-only candidates

These are absent from the official page but show real adoption and declare a
Solid dependency. The TanStack ones are the clearest coverage gap because the
registry already tracks two packages from the same suite.

| Package | Weekly | Latest | Declares |
|---|---:|---|---|
| `@tanstack/solid-router` | 274,585 | 1.170.44 | `solid-js ^1.9.10` |
| `@tanstack/solid-start` | 170,806 | 1.170.1 | `solid-js >=1.0.0` |
| `@tanstack/solid-table` | 91,067 | 9.3.1 | `solid-js >=1.3` |
| `@tanstack/solid-form` | 56,902 | 1.33.6 | `solid-js ^1.9.9` |
| `@tanstack/solid-db` | 23,238 | 1.0.0-rc.1.8 | `solid-js ^1.9.0` |
| `solid-devtools` | 83,332 | 0.34.5 | `solid-js ^1.9.0` |
| `solid-use` | 520,413 | 1.0.0 | `solid-js ^2.0.0` |
| `solid-floating-ui` | 315,396 | 2.0.0 | `solid-js ^2.0.0` |
| `@solidjs/element` | 15,392 | 2.0.2 | `solid-js ^2.0.4` |

## Do not add

- **Superseded names.** `solid-router` (0.3.3), `solid-meta` (0.28.1),
  `solid-start` (0.3.11), `solid-testing-library` (0.5.1) and `solid-element`
  (1.9.2) all predate the scoped packages that replace them. For the first four
  those replacements are already tracked; `solid-element`'s replacement,
  `@solidjs/element`, is a candidate above. The replacement is a registry
  `supersededBy` entry, not a new tracked package under the old name.
- **Transitive internals.** `solid-presence`, `solid-prevent-scroll`,
  `@kobalte/utils`, `@corvu/*` and other packages that mostly arrive as
  dependencies of a tracked or candidate library. Their download counts are
  driven by someone else's install, so they would distort adoption ordering.
- **Core packages.** `solid-js`, `@solidjs/web`, `@solidjs/signals`,
  `@solidjs/compiler` and `@solidjs/babel-plugin` are the Solid runtime and
  toolchain, already watched by [`rules/solid-packages.yml`](../../rules/solid-packages.yml).
  The registry tracks packages built on them, not the core itself.
- **Family members already represented.** `@solid-primitives/rootless` and the
  other sub-packages roll up to the `solid-primitives` family; the registry
  already carries three of them, so more are optional rather than a gap.

## Limits of this note

- Every "declares" value is a declaration (`D`), not a scan or a smoke test.
  A package can admit Solid 2 in its peer range and still import removed APIs,
  so none of these candidates has a status until the pipeline runs.
- Download counts are a snapshot for one week and are context, not merit, as
  [`docs/METHODOLOGY.md`](../METHODOLOGY.md) §7 requires.
- The page reports 156 results but only 130 links to GitHub or npm were
  captured, because some cards link to their own sites. The 96 figure is
  therefore a lower bound on the npm packages the page lists.
- Discovery is a proposal mechanism: per §7, candidates are never auto-promoted.
  Promoting any of these means adding a YAML file per package under
  `registry/packages/`, then running the collect and verify workflows so the
  site gets evidence rather than a declaration.
