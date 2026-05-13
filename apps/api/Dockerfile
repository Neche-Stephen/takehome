# API image.
# The API spawns the scraper as a child process, so this image also carries
# Playwright + Chromium. The official Playwright image bundles a matching
# Chromium build, sparing us a "playwright install" at startup and the
# version-skew bugs that come with mismatched API and browser versions.
FROM mcr.microsoft.com/playwright:v1.46.0-jammy AS base

ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@9.5.0 --activate

WORKDIR /app

# -----------------------------------------------------------------------------
# Dependency stage: install workspace deps with the lockfile, so we can leverage
# Docker layer caching when only source changes.
# -----------------------------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/db/package.json ./packages/db/
COPY apps/api/package.json ./apps/api/
COPY apps/scraper/package.json ./apps/scraper/
# Web isn't needed for the API image, but pnpm requires every workspace pkg
# referenced from pnpm-workspace.yaml to exist. We give it an empty stub.
RUN mkdir -p apps/web && echo '{"name":"@app/web","version":"0.1.0","private":true}' > apps/web/package.json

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

# SQLite lives in /data — mounted as a volume in compose. The Prisma client
# resolves "file:" paths relative to packages/db/prisma/; the env var below
# tells it to look at /data/dev.db instead.
ENV DATABASE_URL=file:/data/dev.db
ENV API_PORT=4000
EXPOSE 4000

# tsx is already in workspace deps (devDep of @app/api), but in production we
# could compile to JS. For takehome simplicity we run TS directly.
CMD ["pnpm", "--filter", "@app/api", "exec", "tsx", "src/index.ts"]
