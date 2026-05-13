# API image.
# The API spawns the scraper as a child process, so this image also carries
# Playwright + Chromium. The official Playwright image bundles a matching
# Chromium build, sparing us a "playwright install" at startup and the
# version-skew bugs that come with mismatched API and browser versions.
#
# IMPORTANT: keep this image version in lockstep with the playwright npm
# package version that resolves into pnpm-lock.yaml. Currently 1.60.0.
# When you bump the npm package, bump this tag in the same commit, or the
# scraper will fail at runtime with "Executable doesn't exist at /ms-playwright/...".
FROM mcr.microsoft.com/playwright:v1.60.0-jammy AS base

# Important: do NOT set NODE_ENV=production here. pnpm install honors that
# and skips devDependencies — but tsx, prisma CLI, and the Next.js build
# toolchain are all devDeps. We set NODE_ENV in the runtime stage only.
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@9.5.0 --activate

WORKDIR /app

# -----------------------------------------------------------------------------
# Dependency stage: install workspace deps with the lockfile, so we can leverage
# Docker layer caching when only source changes.
# -----------------------------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.base.json ./
# Copy the real package.json files (not stubs) for every workspace, including
# ones this image doesn't run. pnpm --frozen-lockfile verifies that each
# workspace's package.json still matches its lockfile entry, and stubs fail
# that check. Source code isn't copied yet, so a code-only change still hits
# this cached layer.
COPY packages/shared/package.json ./packages/shared/
COPY packages/db/package.json ./packages/db/
COPY apps/api/package.json ./apps/api/
COPY apps/scraper/package.json ./apps/scraper/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile \
    --filter @app/api... \
    --filter @app/scraper...

# -----------------------------------------------------------------------------
# Build stage: copy source, generate Prisma client, compile TS.
# -----------------------------------------------------------------------------
FROM deps AS build
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/scraper ./apps/scraper

# Generate the Prisma client into node_modules so the runtime image can use it.
RUN pnpm --filter @app/db exec prisma generate

# -----------------------------------------------------------------------------
# Runtime stage: only what we need to run.
# -----------------------------------------------------------------------------
FROM base AS runtime
COPY --from=build /app /app

# The scraper's start script (apps/scraper/package.json) uses tsx's
# `--env-file=../../.env` flag so the standalone CLI (`pnpm scrape`) works on
# a fresh clone. In the container, env vars come from compose — there's no
# .env file. Drop an empty one so the flag is satisfied without overriding
# anything; compose's env still takes effect.
RUN touch /app/.env

# Set production *after* install, so tsx / prisma CLI / etc. from devDeps are
# present but the API process itself runs with NODE_ENV=production.
ENV NODE_ENV=production
# SQLite lives in /data — mounted as a volume in compose. We override
# DATABASE_URL via env so the absolute "file:" path doesn't depend on Prisma's
# "relative to schema.prisma" path resolution.
ENV DATABASE_URL=file:/data/dev.db
ENV API_PORT=4000
EXPOSE 4000

# tsx is in devDeps; we kept it because for takehome simplicity we run TS
# directly rather than adding a tsc build step.
CMD ["pnpm", "--filter", "@app/api", "exec", "tsx", "src/index.ts"]
