// Screenshot matrix for the release QA pass: every screen and the main
// overlays, at every width.
//
//   npx -y node@22 scripts/qa-screenshots.mjs --label=baseline
//
// Needs the dev server (:3000), the API, and the seeded demo user. Run it with
// Node 22 - Playwright's Chromium hangs on launch under Node 26.
// Output: .next-screenshots/qa/<label>/<width>/.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")),
);
const BASE = args.base ?? "http://localhost:3000";
const OUT = join(".next-screenshots", "qa", args.label ?? "run");
const EMAIL = process.env.QA_EMAIL ?? "demo@relorum.local";
const PASSWORD = process.env.QA_PASSWORD ?? "devpassword123";

const ALL_VIEWPORTS = [
  { name: "375", width: 375, height: 812 },
  { name: "768", width: 768, height: 1024 },
  { name: "1024", width: 1024, height: 768 },
  { name: "1440", width: 1440, height: 900 },
];
// --widths=375,768 limits the viewports; --only=overlays skips the page shots.
const VIEWPORTS = args.widths
  ? ALL_VIEWPORTS.filter((v) => args.widths.split(",").includes(v.name))
  : ALL_VIEWPORTS;
const PAGES = args.only !== "overlays";
const PUBLIC_ROUTES = ["/signin", "/signup", "/marketing", "/legal", "/legal/terms"];
const APP_ROUTES = ["/", "/items", "/calendar", "/expenses", "/settings"];

const slug = (route) => (route === "/" ? "home" : route.slice(1).replaceAll("/", "-"));

async function open(page, route) {
  await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(500);
}

async function shoot(page, viewport, route, name = slug(route)) {
  await open(page, route);
  await page.screenshot({ path: join(OUT, viewport.name, `${name}.png`) });
}

async function login(page) {
  await page.goto(BASE + "/signin", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle"); // let the form hydrate before submitting
  await page.getByPlaceholder("Email").fill(EMAIL);
  await page.getByPlaceholder("Password").fill(PASSWORD);
  await page.keyboard.press("Enter");
  await page.waitForURL((url) => !url.pathname.startsWith("/signin"), { timeout: 15000 });
}

// Overlays are opened by clicking, the way a user does, so route
// interception and open transitions behave as in the real app. A missing
// trigger is reported, not fatal - the matrix has to keep running.
const OVERLAYS = [
  {
    name: "item-drawer",
    route: "/items",
    trigger: (page) => page.locator('a[href^="/items/"]').first().click({ timeout: 5000 }),
  },
  {
    name: "add-item",
    route: "/items",
    trigger: (page) =>
      page.getByRole("button", { name: /add/i }).first().click({ timeout: 5000 }),
  },
  {
    name: "new-goal",
    route: "/expenses",
    trigger: (page) => page.getByText("New goal").first().click({ timeout: 5000 }),
  },
  {
    name: "flexible",
    route: "/expenses",
    trigger: (page) => page.getByText("Flexible", { exact: true }).first().click({ timeout: 5000 }),
  },
];

async function shootOverlays(page, viewport) {
  for (const { name, route, trigger } of OVERLAYS) {
    try {
      await open(page, route);
      await trigger(page);
      await page.waitForTimeout(900);
      await page.screenshot({ path: join(OUT, viewport.name, `overlay-${name}.png`) });
    } catch (e) {
      console.log(`  ${viewport.name} ${name}: skipped (${e.message.split("\n")[0]})`);
    }
  }
}

const browser = await chromium.launch();
try {
  for (const viewport of VIEWPORTS) {
    mkdirSync(join(OUT, viewport.name), { recursive: true });
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 2,
      hasTouch: viewport.width < 1024,
      isMobile: viewport.width < 768,
    });
    const page = await context.newPage();

    if (PAGES) for (const route of PUBLIC_ROUTES) await shoot(page, viewport, route);

    await login(page);
    if (PAGES) {
      for (const route of APP_ROUTES) await shoot(page, viewport, route);

      await open(page, "/items");
      const itemHref = await page
        .locator('a[href^="/items/"]')
        .first()
        .getAttribute("href")
        .catch(() => null);
      if (itemHref) await shoot(page, viewport, itemHref, "item-page");
    }

    await shootOverlays(page, viewport);
    console.log(`${viewport.name}: done`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`Screenshots in ${OUT}`);
