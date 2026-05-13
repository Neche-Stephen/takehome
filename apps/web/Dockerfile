# Web image. No Playwright needed here — pure Next.js.
FROM node:20-alpine AS base

ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@9.5.0 --activate

WORKDIR /app

# -----------------------------------------------------------------------------
# Deps
# -----------------------------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/web/package.json ./apps/web/
# Stubs for workspace packages the web app doesn't depend on (pnpm requires
# every workspace entry from pnpm-workspace.yaml to exist).
RUN mkdir -p packages/db apps/api apps/scraper \
 && echo '{"name":"@app/db","version":"0.1.0","private":true}' > packages/db/package.json \
 && echo '{"name":"@app/api","version":"0.1.0","private":true}' > apps/api/package.json \
 && echo '{"name":"@app/scraper","version":"0.1.0","private":true}' > apps/scraper/package.json

RUN pnpm install --frozen-lockfile --filter @app/web...

# -----------------------------------------------------------------------------
# Build
# -----------------------------------------------------------------------------
FROM deps AS build
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web

# next build needs the API_URL at build time only for the server bundle that's
# not statically rendered. We bake a placeholder; runtime env overrides.
ENV NEXT_TELEMETRY_DISABLED=1
# Bypass the package.json 'build' script (which wraps `next build` in
# dotenv-cli pointing at root .env). In the container the env vars come
# from compose, so dotenv-cli would only complicate things.
RUN pnpm --filter @app/web exec next build

# -----------------------------------------------------------------------------
# Runtime
# -----------------------------------------------------------------------------
FROM base AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000
COPY --from=build /app /app
EXPOSE 3000
# Skip the package.json `start` script for the same reason as `build` above
# — env vars come from compose, not a root .env file.
CMD ["pnpm", "--filter", "@app/web", "exec", "next", "start"]
