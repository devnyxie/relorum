# The web app. Holds no configuration: API_URL and the rest are read at
# runtime, so one image serves any instance.
FROM node:24-alpine AS base
WORKDIR /app
RUN corepack enable
ENV CI=true NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
# git and bash fetch the brand icon set, which isn't committed.
RUN apk add --no-cache git bash
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN scripts/pull-icons.sh && node scripts/build-icon-manifest.mjs
RUN pnpm build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S -g 1001 relorum && adduser -S -u 1001 -G relorum relorum
COPY --from=builder /app/public ./public
COPY --from=builder --chown=relorum:relorum /app/.next/standalone ./
COPY --from=builder --chown=relorum:relorum /app/.next/static ./.next/static
USER relorum
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/signin >/dev/null || exit 1
CMD ["node", "server.js"]
