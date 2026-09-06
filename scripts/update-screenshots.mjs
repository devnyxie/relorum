#!/usr/bin/env node
// Re-captures the marketing screenshots in public/screenshots/ from the real
// app, so the waitlist page never drifts from what the product actually looks
// like. Builds a production bundle into its own dist dir (so it never touches
// the `.next` a `next dev` session might be using) and boots it on its own
// port, logging in as a real user first (see below) since middleware.ts now
// gates every app route on a session cookie, not an env var. Safe to run
// while `next dev` is up.
//
// Usage: pnpm screenshots

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nextBin = path.join(root, "node_modules", ".bin", "next");

// The Go API's CORS only allows one origin - config.FrontendURL(), i.e.
// FRONTEND_URL from server/.env (server/main.go's CORSWithConfig) - so the
// browser's client-side fetch("/auth/me", { credentials: "include" }) calls
// get silently CORS-blocked unless this server's own origin matches it
// exactly, port included. The app then just renders its logged-out state
// (the marketing page) instead of erroring, which is what made this so easy
// to miss: the login step above succeeds, the cookie is real and correctly
// attached, and the page still shows /marketing. Default the screenshot
// port to FRONTEND_URL's own port for that reason - override with
// SCREENSHOT_PORT only if you've also changed FRONTEND_URL to match.
const defaultPort = (() => {
  try {
    return new URL(process.env.FRONTEND_URL ?? "http://localhost:3000").port || "80";
  } catch {
    return "3000";
  }
})();
const port = process.env.SCREENSHOT_PORT ?? defaultPort;
const baseUrl = `http://localhost:${port}`;
const buildEnv = {
  ...process.env,
  SCREENSHOT_DIST_DIR: ".next-screenshots",
};

// middleware.ts redirects any request without a jinsei_session cookie to
// /marketing - so every target below needs a real logged-in session.
// Defaults to the seeded demo account (server/devseed.go, SEED_DEV_DATA=true)
// but both the account and the API it logs into are overridable, same
// pattern as SCREENSHOT_PORT above.
const apiUrl = process.env.SCREENSHOT_API_URL ?? "http://localhost:8090";
const loginEmail = process.env.SCREENSHOT_EMAIL ?? "demo@jinseiloop.local";
const loginPassword = process.env.SCREENSHOT_PASSWORD ?? "devpassword123";

const targets = [
  { route: "/", file: "home.png" },
  { route: "/items", file: "items.png" },
  { route: "/calendar", file: "calendar.png" },
  { route: "/expenses", file: "expenses.png" },
];

// `next build`/`next start` rewrite these to point at whatever dist dir was
// built last (see next-env.d.ts's own "should not be edited" comment) -
// snapshot and restore them so this script never leaves stray diffs on files
// a `next dev` session also touches.
const guardedFiles = ["tsconfig.json", "next-env.d.ts"].map((f) => path.join(root, f));

function snapshotGuardedFiles() {
  return new Map(guardedFiles.map((f) => [f, readFileSync(f, "utf8")]));
}

function restoreGuardedFiles(snapshot) {
  for (const [f, contents] of snapshot) {
    if (readFileSync(f, "utf8") !== contents) writeFileSync(f, contents);
  }
}

function run(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: root, stdio: "inherit", env });
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} exited with code ${code}`)),
    );
  });
}

async function waitForServer(child, url, timeoutMs = 30000) {
  let crashed = null;
  child.on("exit", (code) => {
    if (code !== 0) crashed = new Error(`server process exited early with code ${code}`);
  });

  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (crashed) throw crashed;
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(300);
  }
  throw new Error(`Server at ${url} did not respond within ${timeoutMs}ms`);
}

async function main() {
  const fileSnapshot = snapshotGuardedFiles();

  console.log("Building production bundle...");
  await run(nextBin, ["build"], buildEnv);

  console.log(`Starting production server on port ${port}...`);
  const server = spawn(nextBin, ["start", "-p", port], {
    cwd: root,
    env: buildEnv,
    stdio: "inherit",
  });

  const cleanup = () => {
    if (!server.killed) server.kill();
    restoreGuardedFiles(fileSnapshot);
  };
  process.on("exit", cleanup);
  process.on("SIGINT", () => {
    cleanup();
    process.exit(1);
  });

  try {
    await waitForServer(server, baseUrl);
    console.log("Server ready. Launching browser...");

    let browser;
    try {
      browser = await chromium.launch();
    } catch (err) {
      console.error(
        "\nCouldn't launch Chromium. If this is a fresh install, run:\n  pnpm exec playwright install chromium\n",
      );
      throw err;
    }

    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2, // matches the existing 2880x1800 retina screenshots
    });

    console.log(`Logging in as ${loginEmail} against ${apiUrl}...`);
    const loginRes = await page.request.post(`${apiUrl}/auth/login`, {
      data: { email: loginEmail, password: loginPassword },
    });
    if (!loginRes.ok()) {
      throw new Error(
        `Login failed (${loginRes.status()}) - is the Go API running at ${apiUrl} with SEED_DEV_DATA=true, ` +
          `or did you need to set SCREENSHOT_EMAIL/SCREENSHOT_PASSWORD/SCREENSHOT_API_URL?`,
      );
    }
    // page.request shares the browser context's cookie jar, so the
    // jinsei_session cookie set by /auth/login above is already attached
    // to `page` - cookies match by host, not port, so it's sent to both
    // the API (this request) and the Next.js app (below) on localhost.

    for (const { route, file } of targets) {
      const url = `${baseUrl}${route}`;
      const outPath = path.join(root, "public", "screenshots", file);
      console.log(`Capturing ${url} -> public/screenshots/${file}`);
      await page.goto(url, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      await page.screenshot({ path: outPath });
    }

    await browser.close();
    console.log("\nDone. Updated public/screenshots/{home,items,calendar,expenses}.png");
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
