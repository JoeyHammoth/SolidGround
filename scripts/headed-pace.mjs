// Repeatable headed-Chrome frame pacing: the input path the budget cannot take.
//
// `pnpm run test:pace` scrolls from script, which puts Chrome on its
// main-thread path. A real wheel gesture is composited instead, so this script
// drives system Chrome (not bundled Chromium) with 30 wheel notches and reports
// what a reader actually gets. It needs hardware compositing to mean anything,
// so it prints the GPU it found first and says so if Chrome fell back to
// software rendering.
//
// Serve the built site before running it, for example:
//   pnpm run site:build
//   pnpm exec astro preview --root site --port 4321 --host 127.0.0.1
//   pnpm run pace:headed
import { chromium } from "@playwright/test";

const base = (process.argv[2] ?? "http://127.0.0.1:4321").replace(/\/$/, "");
const paths = ["/", "/packages/", "/packages/@astrojs__solid-js/"];
const views = [
  { label: "desktop", viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 },
  { label: "phone", viewport: { width: 375, height: 812 }, deviceScaleFactor: 2 },
];
const ROUNDS = 3;
const PASSES = 3;

const browser = await chromium.launch({ channel: "chrome", headless: false });

try {
  const session = await browser.newBrowserCDPSession();
  const info = await session.send("SystemInfo.getInfo");
  const aux = info.gpu.auxAttributes ?? {};
  console.log(`gl renderer: ${aux.glRenderer ?? "(none)"}`);
  const parts = aux.glImplementationParts;
  console.log(`compositing: ${Array.isArray(parts) ? parts.join(", ") : (parts ?? aux.glImplementation ?? "(none)")}`);
  console.log(`gpu compositing: ${info.gpu.featureStatus?.gpu_compositing ?? "(unknown)"}`);
  if (aux.softwareRendering === true) {
    console.log("software rendering is active: these numbers are not comparable with a real GPU");
  }

  const wheelPass = async (page) => {
    const sampling = page.evaluate(async () => {
      const deltas = [];
      let last = performance.now();
      const start = last;
      await new Promise((resolve) => {
        const tick = (now) => {
          deltas.push(now - last);
          last = now;
          if (now < start + 1600) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      deltas.shift();
      return deltas;
    });
    for (let i = 0; i < 30; i += 1) {
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(53);
    }
    const deltas = await sampling;
    const sorted = [...deltas].sort((a, b) => a - b);
    const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
    return {
      frames: deltas.length,
      p50: Number(at(0.5).toFixed(1)),
      p95: Number(at(0.95).toFixed(1)),
      max: Number(Math.max(...deltas).toFixed(1)),
      over20: deltas.filter((delta) => delta > 20).length,
    };
  };

  const toTop = async (page, wait) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(wait);
  };

  const summary = [];
  for (const view of views) {
    for (const path of paths) {
      const context = await browser.newContext({
        viewport: view.viewport,
        deviceScaleFactor: view.deviceScaleFactor,
      });
      const page = await context.newPage();
      await page.goto(base + path, { waitUntil: "load" });
      await page.waitForTimeout(1200);

      // The first pass after load rasterises the page for the first time, which
      // is a real cost but not the steady-state cadence; it is reported alone.
      const cold = await wheelPass(page);
      await toTop(page, 400);

      const rounds = [];
      for (let round = 0; round < ROUNDS; round += 1) {
        const passes = [];
        for (let pass = 0; pass < PASSES; pass += 1) {
          if (pass > 0) await toTop(page, 300);
          passes.push(await wheelPass(page));
        }
        rounds.push(passes);
      }

      const warm = rounds.flat();
      const p95 = warm.map((pass) => pass.p95);
      const slowest = Math.max(...warm.map((pass) => pass.max));
      console.log(`${view.label} ${path}`);
      console.log(`  first pass ${JSON.stringify(cold)}`);
      for (const [index, passes] of rounds.entries()) {
        console.log(`  round ${index + 1} ${passes.map((pass) => JSON.stringify(pass)).join(" ")}`);
      }
      summary.push({ label: `${view.label} ${path}`, cold, p95: [Math.min(...p95), Math.max(...p95)], slowest });
      await context.close();
    }
  }

  console.log("\nsummary (warm passes only)");
  for (const row of summary) {
    console.log(
      `  ${row.label.padEnd(38)} p95 ${row.p95[0]}–${row.p95[1]} ms, slowest ${row.slowest} ms, ` +
        `first pass max ${row.cold.max} ms`,
    );
  }
} finally {
  await browser.close();
}
