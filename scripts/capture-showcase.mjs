// Product screenshots for the landing page, taken from the seeded demo
// account so they show real-shaped data without anyone's real account.
//
//   (cd server && make reseed-demo)   # history current to today
//   node scripts/capture-showcase.mjs
//
// Needs the dev server (:3000) and the API. Writes 2x WebP into
// public/screenshots/.
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.SHOWCASE_BASE ?? "http://localhost:3000";
const EMAIL = "demo@relorum.local";
const PASSWORD = "devpassword123";
const OUT = join("public", "screenshots");
const VIEWPORT = { width: 1440, height: 900 };
const WEBP_QUALITY = 0.9;

const SHOTS = [{ name: "expenses", route: "/expenses" }];

// Dev-only chrome that must never reach a public image.
const HIDE_DEV_UI = "nextjs-portal, [data-nextjs-toast] { display: none !important; }";

async function login(page) {
  await page.goto(BASE + "/signin", { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.keyboard.press("Enter");
  await page.waitForURL((url) => !url.pathname.startsWith("/signin"), { timeout: 15000 });
}

// Chromium's own encoder, so the script needs no image library.
async function toWebp(page, png) {
  const dataUrl = await page.evaluate(
    async ({ b64, quality }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d").drawImage(img, 0, 0);
      return canvas.toDataURL("image/webp", quality);
    },
    { b64: png.toString("base64"), quality: WEBP_QUALITY },
  );
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, reducedMotion: "reduce" });
const page = await context.newPage();
await login(page);

for (const shot of SHOTS) {
  await page.goto(BASE + shot.route, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: HIDE_DEV_UI });
  // Show the tracked items, the way a user would unfold them.
  const expandTracked = page.getByRole("button", { name: "Expand Tracked" });
  if (await expandTracked.isVisible()) await expandTracked.click();
  await page.waitForTimeout(1500); // charts and the fold settle
  const webp = await toWebp(page, await page.screenshot());
  const file = join(OUT, `${shot.name}.webp`);
  writeFileSync(file, webp);
  console.log(`${file}  ${(webp.length / 1024).toFixed(0)} KB`);
}

await browser.close();
