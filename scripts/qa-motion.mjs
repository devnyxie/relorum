// Fails if any overlay opens or closes without animating.
//
//   npx -y node@22 scripts/qa-motion.mjs
//
// Samples the overlay popup's box and opacity every frame around an open and a
// close (drawer sheets slide, desktop dialogs fade and scale). A transition
// that plays shows many distinct states; one that is skipped (overlay mounted
// at the moment it opens, or unmounted the moment it closes) shows one. Needs the dev server, the API and the seeded demo user.
import { chromium } from "playwright";

const BASE = process.env.QA_BASE ?? "http://localhost:3000";
// A skipped transition shows 1 state; the shortest real one (the 150ms desktop
// dialog fade) still shows 5+.
const MIN_FRAMES = 4;

const CASES = [
  { name: "expenses / Flexible", route: "/expenses", open: (p) => p.getByText("Flexible", { exact: true }).first().click() },
  { name: "expenses / New goal", route: "/expenses", open: (p) => p.getByText("New goal").first().click() },
  { name: "home / New goal", route: "/", open: (p) => p.getByText("New goal").first().click() },
  { name: "items / Add item", route: "/items", open: (p) => p.getByRole("button", { name: /add/i }).first().click() },
  { name: "items / item drawer", route: "/items", open: (p) => p.locator('a[href^="/items/"]').first().click() },
];

// Counts distinct popup states in the 900ms after the popup first appears. The
// window is anchored to appearance, not to the click: an intercepted route can
// take a variable time to render, and a fixed window would end before it shows.
const distinctPositions = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const start = performance.now();
        const seen = new Set();
        let first = null;
        const tick = () => {
          const now = performance.now();
          const el = document.querySelector('[data-slot="drawer-popup"], [role="dialog"]');
          if (el) {
            first ??= now;
            const r = el.getBoundingClientRect();
            const opacity = Number(getComputedStyle(el).opacity).toFixed(2);
            seen.add(`${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${opacity}`);
          }
          if ((first !== null && now - first >= 900) || now - start >= 5000) resolve(seen.size);
          else requestAnimationFrame(tick);
        };
        tick();
      }),
  );

const browser = await chromium.launch();
let failed = 0;
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 768,
      isMobile: width < 768,
    });
    const page = await context.newPage();
    await page.goto(`${BASE}/signin`);
    await page.waitForLoadState("networkidle"); // let the form hydrate before submitting
    await page.getByPlaceholder("Email").fill(process.env.QA_EMAIL ?? "demo@relorum.local");
    await page.getByPlaceholder("Password").fill(process.env.QA_PASSWORD ?? "devpassword123");
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => !url.pathname.startsWith("/signin"));

    for (const { name, route, open } of CASES) {
      // Warm-up pass: the dev server compiles a route on its first hit, which
      // would otherwise be measured as a missing transition.
      await page.goto(BASE + route);
      await page.waitForLoadState("networkidle");
      await open(page);
      await page.waitForTimeout(1500);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(1000);

      await page.goto(BASE + route);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(500);

      const opening = distinctPositions(page);
      await open(page);
      const openFrames = await opening;

      await page.waitForTimeout(1200);
      const closing = distinctPositions(page);
      await page.keyboard.press("Escape");
      const closeFrames = await closing;

      const ok = openFrames >= MIN_FRAMES && closeFrames >= MIN_FRAMES;
      if (!ok) failed++;
      console.log(`${ok ? "PASS" : "FAIL"}  ${width}px  ${name}  open=${openFrames} close=${closeFrames}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
