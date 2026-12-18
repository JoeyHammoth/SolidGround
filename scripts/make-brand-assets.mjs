#!/usr/bin/env node
/**
 * Generate the brand assets from site/src/theme.json.
 *
 * Every structural image in the repository docs and the site comes from here:
 * the README and wiki banner, the npm logo, the site constellation, and the
 * social preview. They are committed, so GitHub serves them without a
 * third-party host, and regenerating them is one command:
 *
 *   node scripts/make-brand-assets.mjs          # write
 *   node scripts/make-brand-assets.mjs --check  # fail if a committed file is stale
 *
 * The palette is hex, not oklch(), because SVG renderers do not reliably parse
 * oklch(). Contrast is asserted below so a palette tweak cannot quietly ship
 * unreadable text.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const theme = JSON.parse(readFileSync(path.join(root, "site/src/theme.json"), "utf8"));
const check = process.argv.includes("--check");

const SANS =
  "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

const esc = (value) =>
  String(value).replace(/[<>&"']/g, (character) => `&#${character.charCodeAt(0)};`);

// WCAG 2.x relative luminance and contrast.
const channel = (value) => {
  const v = value / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
};
const contrast = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

function assertContrast(scheme) {
  const palette = theme.palette[scheme];
  const checks = [
    ["fg on bg", palette.fg, palette.bg, 4.5],
    ["muted on bg", palette.muted, palette.bg, 4.5],
    ["accent on bg", palette.accent, palette.bg, 3],
    ["accent2 on bg", palette.accent2, palette.bg, 3],
  ];
  for (const [label, fg, bg, minimum] of checks) {
    const got = contrast(fg, bg);
    if (got < minimum) {
      throw new Error(`${scheme}: ${label} is ${got.toFixed(2)}:1, needs ${minimum}:1`);
    }
  }
}

/** Deterministic pseudo-random so regenerating never churns the diff. */
function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function auroraMotif(palette, width, height, seed = 7, showParticles = true) {
  const next = random(seed);
  const particles = showParticles ? Array.from({ length: 90 }, () => {
    const x = width * 0.46 + next() * width * 0.54;
    const y = next() * height;
    const radius = (0.7 + next() * 1.8).toFixed(1);
    const colour = next() > 0.45 ? palette.accent : palette.accent2;
    const opacity = (0.18 + next() * 0.6).toFixed(2);
    return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${radius}" fill="${colour}" opacity="${opacity}"/>`;
  }).join("") : "";

  return `<defs>
  <radialGradient id="aurora" cx="82%" cy="8%" r="78%">
    <stop offset="0" stop-color="${palette.accent}" stop-opacity=".34"/>
    <stop offset=".55" stop-color="${palette.accent2}" stop-opacity=".12"/>
    <stop offset="1" stop-color="${palette.bg}" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="${width}" height="${height}" fill="url(#aurora)"/>
${particles}`;
}

/**
 * The header illustration: a reactive signal graph around a SolidJS 2 core,
 * with the six evidence levels as nodes above layered ground. It is
 * decorative and encodes no live status or package counts, so it cannot go
 * stale when the dataset changes. Local coordinates are 520 by 280.
 */
function headerArt(palette) {
  const accent = palette.accent;
  const accent2 = palette.accent2;
  const core = { x: 260, y: 138 };
  const nodes = [
    { letter: "D", x: 260, y: 54, tone: accent },
    { letter: "S", x: 366, y: 96, tone: accent },
    { letter: "B", x: 366, y: 180, tone: accent },
    { letter: "T", x: 260, y: 222, tone: accent2 },
    { letter: "A", x: 154, y: 180, tone: accent2 },
    { letter: "U", x: 154, y: 96, tone: accent2 },
  ];
  const links = nodes
    .map((node) => `<line x1="${core.x}" y1="${core.y}" x2="${node.x}" y2="${node.y}"/>`)
    .join("");
  const evidence = nodes
    .map(
      (node) =>
        `<circle cx="${node.x}" cy="${node.y}" r="20" fill="none" stroke="${node.tone}" stroke-opacity=".18"/>\n` +
        `<circle cx="${node.x}" cy="${node.y}" r="15" fill="${palette.panel}" stroke="${node.tone}" stroke-width="1.6"/>\n` +
        `<text x="${node.x}" y="${node.y + 4.5}" text-anchor="middle" font-family="${MONO}" font-size="12" font-weight="700" fill="${palette.fg}">${node.letter}</text>`,
    )
    .join("\n");
  return `<defs>
  <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="${accent}" stop-opacity=".24"/>
    <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="signalGrad" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="${accent}" stop-opacity=".15"/>
    <stop offset=".5" stop-color="${accent}" stop-opacity=".55"/>
    <stop offset="1" stop-color="${accent2}" stop-opacity=".15"/>
  </linearGradient>
  <pattern id="dotGrid" width="20" height="20" patternUnits="userSpaceOnUse">
    <circle cx="2" cy="2" r="1" fill="${palette.muted}" opacity=".28"/>
  </pattern>
</defs>
<rect x="0" y="0" width="520" height="280" fill="url(#dotGrid)" opacity=".55"/>
<circle cx="${core.x}" cy="${core.y}" r="112" fill="url(#coreGlow)"/>
<path d="M6 148 C 48 112 80 184 122 148 S 192 112 234 148 S 306 184 348 148 S 420 112 462 148 S 500 162 514 148" fill="none" stroke="url(#signalGrad)" stroke-width="2"/>
<g stroke="${accent}" stroke-width="5" opacity=".07">${links}</g>
<g stroke="${accent2}" stroke-width="1.4" opacity=".4">${links}</g>
<circle cx="${core.x}" cy="${core.y}" r="56" fill="none" stroke="${accent}" stroke-opacity=".16"/>
<circle cx="${core.x}" cy="${core.y}" r="44" fill="none" stroke="${accent}" stroke-opacity=".25"/>
${evidence}
<rect x="206" y="116" width="108" height="44" rx="12" fill="${palette.panel2}" stroke="${accent}" stroke-width="1.6"/>
<text x="${core.x}" y="143" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="700" fill="${palette.fg}">SolidJS 2</text>
<path d="M0 236 C 70 224 140 246 210 236 S 350 224 520 240 V280 H0 Z" fill="${accent}" opacity=".1"/>
<path d="M0 246 C 90 235 170 256 260 246 S 400 234 520 250 V280 H0 Z" fill="${accent2}" opacity=".08"/>
<path d="M0 236 C 70 224 140 246 210 236 S 350 224 520 240" fill="none" stroke="${accent}" stroke-width="1.4" opacity=".38"/>
<path d="M0 246 C 90 235 170 256 260 246 S 400 234 520 250" fill="none" stroke="${accent2}" stroke-width="1.1" opacity=".25"/>`;
}

function banner(scheme, width = 1280, height = 320) {
  const palette = theme.palette[scheme];
  const title = theme.site.name;
  const tagline = theme.site.tagline;
  const kicker = "EVIDENCE-BASED SOLIDJS 2 READINESS";
  const chips = [
    { label: "SolidJS 2", width: 92, tone: palette.accent },
    { label: "Evidence + dates", width: 136, tone: palette.accent2 },
    { label: "JSON API", width: 86, tone: palette.accent },
  ];
  let chipX = 72;
  const chipShapes = chips
    .map((chip) => {
      const shape = `<rect x="${chipX}" y="204" width="${chip.width}" height="28" rx="14" fill="${palette.panel}" stroke="${palette.line}"/>\n` +
        `<circle cx="${chipX + 14}" cy="218" r="2.5" fill="${chip.tone}"/>\n` +
        `<text x="${chipX + 24}" y="222" font-family="${MONO}" font-size="11.5" letter-spacing=".4" fill="${palette.fg}">${esc(chip.label)}</text>`;
      chipX += chip.width + 10;
      return shape;
    })
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}: ${esc(tagline)}">
<rect width="${width}" height="${height}" fill="${palette.bg}"/>
${auroraMotif(palette, width, height, 20261218, false)}
<g transform="translate(704 12) scale(0.92)">${headerArt(palette)}</g>
<g transform="translate(72 32)">
  <rect width="28" height="28" rx="8" fill="${palette.panel}" stroke="${palette.line}"/>
  <path d="M6 19h16v3H6zM8 16h12v2H8zM10 13h8v2h-8z" fill="${palette.accent}"/>
  <path d="M14 4l3.5 6h-7z" fill="${palette.accent2}"/>
</g>
<text x="112" y="53" font-family="${MONO}" font-size="12" letter-spacing="2.5" fill="${palette.muted}">${esc(kicker)}</text>
<text x="72" y="145" font-family="${SANS}" font-size="58" font-weight="700" letter-spacing="-1.8" fill="${palette.fg}">${esc(title)}</text>
<text x="72" y="186" font-family="${SANS}" font-size="23" fill="${palette.muted}">${esc(tagline)}</text>
${chipShapes}
<rect x="72" y="283" width="${width - 144}" height="1" fill="${palette.line}"/>
<text x="72" y="302" font-family="${MONO}" font-size="12.5" fill="${palette.muted}">${esc(theme.site.url.replace(/^https:\/\//, ""))}${esc(theme.site.base)}</text>
<text x="${width - 72}" y="302" text-anchor="end" font-family="${MONO}" font-size="11.5" fill="${palette.muted}">DATA CC BY 4.0 · CODE MIT</text>
</svg>`;
}

/** A standalone npm mark for the README, wiki and site header, linked to the CLI package. */
function npmLogo() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="npm">
<rect width="64" height="64" rx="13" fill="#cb3837"/>
<text x="32" y="42" text-anchor="middle" font-family="${SANS}" font-size="27" font-weight="800" letter-spacing="-1.6" fill="#ffffff">npm</text>
</svg>`;
}

/**
 * The Stage graphic: a small dependency constellation. It is decorative — the
 * hero copy and the live table carry the meaning — so it encodes no status and
 * cannot go stale when the dataset changes.
 */
function constellation(scheme, width = 720, height = 540) {
  const palette = theme.palette[scheme];
  const next = random(20261207);
  const centre = { x: width / 2, y: height / 2 };

  const nodes = Array.from({ length: 26 }, (_, index) => {
    // Golden-angle spiral keeps the cluster even without a layout engine.
    const angle = index * 2.399963229728653 + next() * 0.28;
    const radius = 46 + Math.sqrt(index + 1) * 33 + next() * 16;
    return {
      index,
      x: centre.x + Math.cos(angle) * radius,
      y: centre.y + Math.sin(angle) * radius * 0.82,
      r: 3.4 + next() * 4.4 + (index < 3 ? 3 : 0),
      tone: next() > 0.78 ? palette.accent2 : next() > 0.42 ? palette.accent : palette.muted,
      opacity: (0.5 + next() * 0.5).toFixed(2),
    };
  });

  const edges = new Set();
  const lines = [];
  for (const node of nodes) {
    const nearest = nodes
      .filter((other) => other.index !== node.index)
      .map((other) => ({
        other,
        distance: Math.hypot(other.x - node.x, other.y - node.y),
      }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 2);
    for (const { other, distance } of nearest) {
      const key = [node.index, other.index].sort((a, b) => a - b).join("-");
      if (edges.has(key) || distance > 210) continue;
      edges.add(key);
      lines.push(
        `<line x1="${node.x.toFixed(1)}" y1="${node.y.toFixed(1)}" x2="${other.x.toFixed(1)}" y2="${other.y.toFixed(1)}"/>`,
      );
    }
  }

  const halos = nodes
    .filter((node) => node.index < 4)
    .map(
      (node) =>
        `<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="${(node.r * 3.4).toFixed(1)}" fill="${node.tone}" opacity=".08"/>`,
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="A constellation of linked packages, suggesting a dependency graph">
<defs>
  <radialGradient id="glow" cx="50%" cy="46%" r="52%">
    <stop offset="0" stop-color="${palette.accent}" stop-opacity=".22"/>
    <stop offset="1" stop-color="${palette.accent}" stop-opacity="0"/>
  </radialGradient>
</defs>
<circle cx="${centre.x}" cy="${centre.y}" r="${height * 0.46}" fill="url(#glow)"/>
${halos}
<g stroke="${palette.line}" stroke-width="1.1" opacity=".85">${lines.join("")}</g>
${nodes
  .map(
    (node) =>
      `<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="${node.r.toFixed(1)}" fill="${node.tone}" opacity="${node.opacity}"/>`,
  )
  .join("\n")}
<circle cx="${centre.x}" cy="${centre.y}" r="5" fill="${palette.accent}"/>
<circle cx="${centre.x}" cy="${centre.y}" r="13" fill="none" stroke="${palette.accent}" stroke-opacity=".45"/>
</svg>`;
}

function socialPreview() {
  // One image, no colour scheme to follow: the card is always the brand's dark
  // palette. `character.defaultTheme` is the site's default *choice* (system,
  // light or dark), not a palette key, so it must not pick this one.
  const palette = theme.palette.dark;
  const width = 1280;
  const height = 640;
  const title = theme.site.name;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}: ${esc(theme.site.description)}">
<rect width="${width}" height="${height}" fill="${palette.bg}"/>
${auroraMotif(palette, width, height, 21)}
<rect x="96" y="150" width="64" height="5" rx="2.5" fill="${palette.accent}"/>
<text x="96" y="212" font-family="${MONO}" font-size="16" letter-spacing="3.6" fill="${palette.muted}">EVIDENCE · DATES · JSON API</text>
<text x="96" y="330" font-family="${SANS}" font-size="92" font-weight="700" letter-spacing="-3" fill="${palette.fg}">${esc(title)}</text>
<text x="96" y="398" font-family="${SANS}" font-size="34" fill="${palette.fg}" opacity=".92">${esc(theme.site.tagline)}</text>
<text x="96" y="454" font-family="${SANS}" font-size="24" fill="${palette.muted}">SolidJS 2 readiness for every dependency, with the evidence shown.</text>
<rect x="96" y="524" width="${width - 192}" height="1" fill="${palette.line}"/>
<text x="96" y="572" font-family="${MONO}" font-size="18" fill="${palette.muted}">${esc(theme.site.url.replace(/^https:\/\//, ""))}${esc(theme.site.base)}</text>
<text x="${width - 96}" y="572" text-anchor="end" font-family="${MONO}" font-size="18" fill="${palette.muted}">DATA CC BY 4.0 · CODE MIT</text>
</svg>`;
}

const outputs = new Map();
for (const scheme of ["dark", "light"]) {
  assertContrast(scheme);
  outputs.set(`.github/assets/banner-${scheme}.svg`, banner(scheme));
  outputs.set(`docs/assets/hero-constellation-${scheme}.svg`, constellation(scheme));
  outputs.set(`site/public/assets/hero-constellation-${scheme}.svg`, constellation(scheme));
}
outputs.set(".github/assets/npm.svg", npmLogo());
outputs.set("site/public/assets/npm.svg", npmLogo());
outputs.set("docs/assets/social-preview.svg", socialPreview());
outputs.set("site/public/assets/social-preview.svg", socialPreview());

let stale = 0;
for (const [relative, contents] of outputs) {
  const target = path.join(root, relative);
  if (check) {
    let current = "";
    try {
      current = readFileSync(target, "utf8");
    } catch {
      current = "";
    }
    if (current !== contents) {
      console.error(`stale generated asset: ${relative}`);
      stale += 1;
    }
    continue;
  }
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, contents);
  console.log(`wrote ${relative}`);
}

if (check) {
  if (stale > 0) {
    console.error(
      `${stale} generated asset(s) out of date. Run \`node scripts/make-brand-assets.mjs\`.`,
    );
    process.exitCode = 1;
  } else {
    console.log(`${outputs.size} generated asset(s) up to date.`);
  }
}
