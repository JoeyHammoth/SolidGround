// Throttled phone profile: the closest stand-in this workstation offers for a
// mid-range phone.
//
// `pnpm run test:pace` deliberately does not throttle: a CPU-throttled budget
// would grade the runner rather than the page. That leaves the question the
// budget cannot answer — how a page behaves on slower hardware — so this probe
// reports it without asserting anything. It measures at 375 x 812 with DPR 2,
// Chrome's CPU throttled 4x, and scrolling stepped inside the page so CDP
// round-trip jitter does not land in the frame deltas.
//
// Rounds are interleaved: every path is measured once per round, in the same
// order, with a fresh context each time. That makes the per-round rows a
// drift check as well as a sample — if later rounds get slower across every
// path, the host is changing under the measurement, not the pages. The summary
// prints the best sample per path (best-of-N is the honest estimator for "can
// this machine hit this frame rate at all") and the first/last round drift.
//
// The viewport must be nested under `viewport`: Playwright ignores unknown
// context keys, so `{ width, height }` silently falls back to 1280 x 720. That
// is not visible in a frame rate, only in the page height, so the measured
// width is checked against the requested one and every row prints it.
//
// Serve the built site before running it, for example:
//   pnpm run site:build
//   pnpm exec astro preview --root site --port 4321 --host 127.0.0.1
//   pnpm run pace:throttled
//   pnpm run pace:throttled http://127.0.0.1:4321 /packages/
import { chromium } from "@playwright/test";

const base = (process.argv[2] ?? "http://127.0.0.1:4321").replace(/\/$/, "");
const paths = process.argv.length > 3 ? process.argv.slice(3) : ["/"];
const ROUNDS = Number(process.env.ROUNDS ?? 3);
const THROTTLE = Number(process.env.THROTTLE ?? 4);

const VIEW = { width: 375, height: 812, deviceScaleFactor: 2 };
const SAMPLE_MS = 2200;
// The hero's staged draw starts its last edge at ~3.6 s, so a shorter settle
// measures an entrance, not steady-state scrolling.
const SETTLE_MS = Number(process.env.SETTLE ?? 3800);

const browser = await chromium.launch({ channel: "chrome", headless: true });

const stat = (deltas) => {
  const sorted = [...deltas].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
  const span = deltas.reduce((sum, delta) => sum + delta, 0);
  return {
    fps: Number(((deltas.length / span) * 1000).toFixed(1)),
    p50: Number(at(0.5).toFixed(1)),
    p95: Number(at(0.95).toFixed(1)),
    max: Number(Math.max(...deltas).toFixed(1)),
    over50: deltas.filter((delta) => delta > 50).length,
  };
};

const measure = async (path) => {
  const context = await browser.newContext({
    viewport: { width: VIEW.width, height: VIEW.height },
    deviceScaleFactor: VIEW.deviceScaleFactor,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  await cdp.send("Performance.enable");
  await page.goto(base + path, { waitUntil: "load" });
  // Programmatic scrolling would otherwise ride the site's smooth-scroll
  // setting, which is not what a swipe or wheel gesture does.
  await page.addStyleTag({ content: "html{scroll-behavior:auto!important}" });
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  if (width !== VIEW.width) {
    throw new Error(`viewport is ${width} px, not the requested ${VIEW.width} px; refusing to label this run a phone profile`);
  }
  // Let the fonts swap and the staged hero draw finish.
  await page.waitForTimeout(SETTLE_MS);
  // Read metrics only for the scroll window: taken before navigation, task
  // time would include the load and the settle.
  const before = await cdp.send("Performance.getMetrics");

  // Scroll ~17 px per frame for SAMPLE_MS, driven in-page.
  const sample = await page.evaluate(async (duration) => {
    const deltas = [];
    let last = performance.now();
    const start = last;
    const from = window.scrollY;
    await new Promise((resolve) => {
      let step = 0;
      const tick = (now) => {
        deltas.push(now - last);
        last = now;
        if (step % 2 === 0) window.scrollBy(0, 17);
        step += 1;
        if (now < start + duration) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    deltas.shift();
    return {
      deltas,
      scrolled: window.scrollY - from,
      height: document.documentElement.scrollHeight,
    };
  }, SAMPLE_MS);

  const { metrics } = await cdp.send("Performance.getMetrics");
  const start = Object.fromEntries(before.metrics.map((entry) => [entry.name, entry.value]));
  const end = Object.fromEntries(metrics.map((entry) => [entry.name, entry.value]));
  const delta = (name) => (end[name] ?? 0) - (start[name] ?? 0);

  const result = {
    ...stat(sample.deltas),
    width,
    task: Number(delta("TaskDuration").toFixed(2)),
    style: delta("RecalcStyleCount"),
    layout: delta("LayoutCount"),
    scrolled: sample.scrolled,
    height: sample.height,
  };
  await context.close();
  return result;
};

try {
  console.log(
    `throttled phone profile: ${VIEW.width}x${VIEW.height} DPR ${VIEW.deviceScaleFactor}, ` +
      `CPU ${THROTTLE}x, ${ROUNDS} round(s), ${SAMPLE_MS} ms per sample, ${SETTLE_MS} ms settle`,
  );
  console.log(`serving ${base}; this is a report, not a budget\n`);

  const rounds = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    const samples = [];
    for (const path of paths) {
      const result = await measure(path);
      samples.push({ path, ...result });
      console.log(
        `round ${round + 1} ${path.padEnd(30)} w ${result.width} fps ${String(result.fps).padStart(5)} ` +
          `p95 ${String(result.p95).padStart(6)} max ${String(result.max).padStart(6)} ` +
          `over50 ${String(result.over50).padStart(2)} | task ${result.task}s ` +
          `style ${result.style} layout ${result.layout} scrolled ${result.scrolled}/${result.height}`,
      );
    }
    rounds.push(samples);
  }

  console.log("\nbest sample per path:");
  for (const path of paths) {
    const samples = rounds.flat().filter((sample) => sample.path === path);
    const best = samples.reduce((a, b) => (b.fps > a.fps ? b : a));
    console.log(
      `  ${path.padEnd(30)} ${JSON.stringify({
        fps: best.fps,
        p50: best.p50,
        p95: best.p95,
        max: best.max,
        over50: best.over50,
      })} task ${best.task}s style ${best.style} layout ${best.layout}`,
    );
    // A page that did not move cannot be judged at all.
    if (best.scrolled <= 200) console.log(`  warning: ${path} only scrolled ${best.scrolled}px`);
  }

  if (ROUNDS > 1) {
    const mean = (round) => {
      const p95 = round.reduce((sum, sample) => sum + sample.p95, 0) / round.length;
      const fps = round.reduce((sum, sample) => sum + sample.fps, 0) / round.length;
      return { p95: Number(p95.toFixed(1)), fps: Number(fps.toFixed(1)) };
    };
    const first = mean(rounds[0]);
    const last = mean(rounds[rounds.length - 1]);
    console.log(
      `\ndrift across the run, all paths averaged: round 1 p95 ${first.p95} ms / ${first.fps} fps ` +
        `-> round ${ROUNDS} p95 ${last.p95} ms / ${last.fps} fps`,
    );
    if (last.p95 > first.p95 * 1.2 || last.fps < first.fps * 0.8) {
      console.log(
        "  later rounds are slower across every path: suspect the host (thermal or power state), not a page",
      );
    }
  }
} finally {
  await browser.close();
}
