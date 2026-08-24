FROM node:24-alpine AS base
WORKDIR /app

# Required for native deps
RUN apk add --no-cache libc6-compat python3 make g++

# Enable pnpm via Corepack (best practice)
RUN corepack enable

# Without this, pnpm's dependency-status check tries to interactively
# confirm a modules-dir purge and fails outright in a non-TTY RUN step.
ENV CI=true

# Dependencies stage
FROM base AS deps
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml* ./
RUN pnpm install --frozen-lockfile

# Keep browser binaries in the project tree so they're available in later stages.
ENV PLAYWRIGHT_BROWSERS_PATH=/app/.playwright
COPY scripts/install-screenshot-deps.sh ./scripts/install-screenshot-deps.sh
RUN sh ./scripts/install-screenshot-deps.sh

# Build stage
FROM base AS builder

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/.playwright ./.playwright
COPY . .
COPY .env* ./

ENV NEXT_TELEMETRY_DISABLED=1
ENV PLAYWRIGHT_BROWSERS_PATH=/app/.playwright

# NEXT_PUBLIC_* vars are inlined into the client bundle at build time (the
# browser calls the API directly, not this container), so it has to be an
# ARG threaded in via docker-compose's build.args, not just a runtime ENV.
ARG NEXT_PUBLIC_API_URL=""
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

RUN pnpm build

# Runtime stage
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/.env* ./

RUN mkdir -p .next && chown nextjs:nodejs .next

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
