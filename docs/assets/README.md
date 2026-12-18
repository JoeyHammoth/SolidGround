# Brand and media assets

The generated structural images come from [`site/src/theme.json`](../site/src/theme.json)
through one script, so the banner, the npm logo, the constellation and the social
preview cannot drift from the palette or the tagline:

```bash
node scripts/make-brand-assets.mjs           # regenerate
node scripts/make-brand-assets.mjs --check   # fail if a committed file is stale
```

| File | Source | Notes |
|---|---|---|
| `logo.svg` | Original, drawn for this project | MIT; safe to reuse with attribution |
| `hero-constellation.svg` (light/dark) | Generated — `scripts/make-brand-assets.mjs` | Aurora stage graphic: a decorative dependency constellation. Carries no status data, so it cannot go stale |
| `social-preview.svg` / `.png` | Generated from the same script | 1280×640 PNG, under 1 MB; upload it in repository settings |
| `../.github/assets/banner-*.svg` | Generated from the same script | 1280×320 README and wiki banner: a SolidJS 2 signal graph with evidence nodes over layered ground, light and dark pair |
| `../.github/assets/npm.svg` | Generated from the same script | Standalone npm mark linked to `@solid-ground/cli` in the README, wiki and site header |

The site copies of the npm mark, constellation and social preview are written
to `site/public/assets/` by the same script. Edit the generator, not the SVGs.

## Regenerating the social preview PNG

The SVG is the source; the PNG is rasterised with the local Chrome so no new
dependency is needed:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless --disable-gpu --force-device-scale-factor=1 \
  --screenshot=docs/assets/social-preview.png \
  --window-size=1280,640 --hide-scrollbars \
  "file://$PWD/docs/assets/social-preview.svg"
cp docs/assets/social-preview.png site/public/assets/social-preview.png
```

GitHub has no API for the social preview. Upload `docs/assets/social-preview.png`
manually under Settings → General → Social preview.

**Do not** add the SolidJS logo or imply endorsement by the Solid team. See
Solid's [Media & Brand](https://www.solidjs.com/media) guidance.
