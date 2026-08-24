#!/usr/bin/env sh
set -eu

# Installs runtime pieces needed by scripts/update-screenshots.mjs.
# - On Alpine containers, installs Chromium + required shared libs/fonts.
# - Everywhere, installs Playwright's Chromium binary.

if command -v apk >/dev/null 2>&1; then
  apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont
fi

if command -v pnpm >/dev/null 2>&1; then
  pnpm exec playwright install chromium
else
  echo "pnpm is required to install Playwright browser dependencies." >&2
  exit 1
fi
