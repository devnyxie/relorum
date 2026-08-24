#!/usr/bin/env node
// Re-captures the marketing screenshots in public/screenshots/ from the real
// app, so the waitlist page never drifts from what the product actually looks
// like. Builds a production bundle into its own dist dir (so it never touches
// the `.next` a `next dev` session might be using) and boots it on its own
// port with COMING_SOON unset, so it always renders the real dashboard rather
// than the coming-soon gate. Safe to run while `next dev` is up.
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
const port = process.env.SCREENSHOT_PORT ?? "4767";
const baseUrl = `http://localhost:${port}`;
const buildEnv = {
  ...process.env,
  COMING_SOON: "false",
  SCREENSHOT_DIST_DIR: ".next-screenshots",
};

const targets = [
  { route: "/", file: "home.png" },
  { route: "/items", file: "items.png" },
  { route: "/calendar", file: "calendar.png" },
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

    for (const { route, file } of targets) {
      const url = `${baseUrl}${route}`;
      const outPath = path.join(root, "public", "screenshots", file);
      console.log(`Capturing ${url} -> public/screenshots/${file}`);
      await page.goto(url, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      await page.screenshot({ path: outPath });
    }

    await browser.close();
    console.log("\nDone. Updated public/screenshots/{home,items,calendar}.png");
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
