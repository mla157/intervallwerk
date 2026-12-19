# syntax=docker/dockerfile:1
# Production image for the Intervals AI Coach Next.js app (npm workspaces,
# Next.js `output: 'standalone'`). The UI, API routes and in-process scheduler
# all run in this single container; SQLite data lives in the /data volume.

# ---------------------------------------------------------------------------
# Base: shared Node image. NODE_ENV is deliberately NOT "production" here,
# because the builder needs devDependencies (TypeScript, Next.js build tooling).
# ---------------------------------------------------------------------------
FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---------------------------------------------------------------------------
# Dependencies: install the exact locked tree from the npm workspaces manifests.
# Copy manifests first so this layer is cached until dependencies change.
# If a new workspace is added under apps/* or packages/*, add its package.json
# here as well (npm ci resolves the workspace globs from the lockfile).
# ---------------------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
COPY packages/core/package.json ./packages/core/package.json
COPY packages/integrations/package.json ./packages/integrations/package.json
RUN npm ci

# ---------------------------------------------------------------------------
# Builder: compile the Next.js app. `next.config.ts` sets output: 'standalone'
# and outputFileTracingRoot to the repo root, so the standalone bundle ends up
# at apps/web/.next/standalone with a root-level node_modules and
# apps/web/server.js as the entry point.
# ---------------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# apps/web/public is optional in the repo; make sure the directory exists so
# the runner stage can always copy it (real files are kept if present).
RUN mkdir -p apps/web/public \
    && npm run build

# ---------------------------------------------------------------------------
# Runner: minimal runtime image with only the standalone output, static assets,
# optional public files and a writable /data directory for SQLite.
# ---------------------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data
WORKDIR /app

# Standalone bundle -> /app/apps/web/server.js + /app/node_modules + /app/package.json
COPY --from=builder --chown=node:node /app/apps/web/.next/standalone ./
# Static assets are not included in the standalone bundle; place them next to server.js.
COPY --from=builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
# Optional public directory (created empty in the builder if the repo has none).
COPY --from=builder --chown=node:node /app/apps/web/public ./apps/web/public

# /data holds the SQLite database and local runtime state (mounted as a volume).
# The cache directory keeps Next.js free to write runtime cache files as `node`.
RUN mkdir -p /data /app/apps/web/.next/cache \
    && chown -R node:node /data /app/apps/web/.next

USER node

EXPOSE 3000
VOLUME ["/data"]

CMD ["node", "apps/web/server.js"]
