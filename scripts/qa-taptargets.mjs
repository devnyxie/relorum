// Lists interactive elements smaller than 44x44 CSS px on touch widths.
//
//   npx -y node@22 scripts/qa-taptargets.mjs [--width=390]
//
// 44px is Apple's minimum hit target. A control passes if its box is that big
// or taps up to 44px around it still land on it (the Button hit-area slop).
// It reports raw elements, so read it as a worklist, not a verdict. Needs the dev server, the API and the seeded demo user.
import { chromium } from "playwright";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const WIDTH = Number(args.width ?? 390);
const BASE = process.env.QA_BASE ?? "http://localhost:3000";
const ROUTES = ["/", "/tracked", "/calendar", "/expenses", "/settings"];
const MIN = 44;

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: WIDTH, height: 844 },
  hasTouch: true,
  isMobile: true,
});
const page = await context.newPage();
await page.goto(`${BASE}/signin`);
await page.waitForLoadState("networkidle"); // let the form hydrate before submitting
await page.getByPlaceholder("Email").fill(process.env.QA_EMAIL ?? "demo@relorum.local");
await page.getByPlaceholder("Password").fill(process.env.QA_PASSWORD ?? "devpassword123");
await page.keyboard.press("Enter");
await page.waitForURL((url) => !url.pathname.startsWith("/signin"));

let total = 0;
for (const route of ROUTES) {
  await page.goto(BASE + route);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1200);
  const small = await page.evaluate((MIN) => {
    const label = (el) =>
      (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.tagName)
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 36);
    return [...document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]')]
      .filter((el) => el.offsetParent !== null && !el.closest("[aria-hidden='true']"))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < MIN || r.height < MIN))
      // Hit-area slop: probe where a 44px target would extend to.
      .filter(({ el }) => {
        // elementFromPoint only sees the viewport, so bring each control in.
        el.scrollIntoView({ block: "center", inline: "center" });
        return true;
      })
      .map(({ el }) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ el, r }) => {
        const hits = (x, y) => {
          const hit = document.elementFromPoint(x, y);
          return hit !== null && (hit === el || el.contains(hit));
        };
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = Math.max(0, (MIN - r.width) / 2 - 1);
        const dy = Math.max(0, (MIN - r.height) / 2 - 1);
        const wideEnough = r.width >= MIN || (hits(cx - dx, cy) && hits(cx + dx, cy));
        const tallEnough = r.height >= MIN || (hits(cx, cy - dy) && hits(cx, cy + dy));
        return !(wideEnough && tallEnough);
      })
      .map(({ el, r }) => `${Math.round(r.width)}x${Math.round(r.height)}  <${el.tagName.toLowerCase()}> ${label(el)}`);
  }, MIN);
  console.log(`\n${route}  (${small.length} under ${MIN}px)`);
  for (const line of small) console.log("  " + line);
  total += small.length;
}
await browser.close();
console.log(`\nTotal under ${MIN}px at ${WIDTH}px wide: ${total}`);
