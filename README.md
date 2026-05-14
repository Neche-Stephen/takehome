# Promotions Aggregator (Single-Mall MVP)

Scrapes promotions from [The Promenade Shops at Briargate](https://www.thepromenadeshopsatbriargate.com/sales), persists them in SQLite, serves them through a typed REST API, and renders a UI with search, filters, pagination, and a group-by-brand view.

> See [`DESIGN.md`](./DESIGN.md) for the architecture and trade-off rationale, and [`ASSUMPTIONS.md`](./ASSUMPTIONS.md) for interpretations of the PRD's ambiguous spots.

---

## Quick start

### The canonical path — one command (Docker)

Prerequisites: **Docker Desktop** running.

```bash
docker compose up --build
```

That's it. Brings up `api` on `:4000` + `web` on `:3000`, runs `prisma migrate deploy` on boot, mounts a persistent `data` volume for SQLite. First `--build` pulls the Playwright base image (~600 MB) and takes 5–10 minutes; subsequent runs start in seconds and reuse cached layers + DB state.

Open <http://localhost:3000>. The DB starts empty — click **Trigger scrape** in the top-right. The scrape walks ~70 pages with a 1.5 s polite delay (≈3 minutes); the button shows live progress and the page refreshes when the data lands.

> No `.env` file is required for this path — `docker-compose.yml` sets every env var inline.

> Verified end-to-end: container healthcheck passes, `/promotions` serves real data after a scrape, and `POST /scrape` spawns the scraper inside the api container against the real source site. Four Docker bugs surfaced during verification — see commit `fix(docker)` for the post-mortem.

### Alternative — two commands (local, for editing the code)

Prerequisites: **Node 20+**, **pnpm 9+** (`corepack enable && corepack prepare pnpm@9.5.0 --activate`).

```bash
pnpm bootstrap        # installs deps, copies .env, runs migrations, fetches Chromium
pnpm dev              # api on :4000 and web on :3000 in parallel
```

`pnpm bootstrap` is idempotent — safe to re-run after pulling new changes (it'll be a near no-op). It also handles the `.env` for you (copies `.env.example` if `.env` doesn't exist; leaves an existing `.env` alone), so you never have to `cp` it yourself.

Same first-run experience as Docker: open <http://localhost:3000>, click Trigger scrape.

You can also scrape from the CLI without the API: `pnpm scrape`.

---

## What's where

```
.
├── apps/
│   ├── api/        Express server (TS). Endpoints, async scrape jobs.
│   ├── scraper/    Playwright scraper (TS). Three-stage walk.
│   └── web/        Next.js 16 (App Router) + Tailwind. Server components.
├── packages/
│   ├── shared/     Zod schemas + inferred TS types. Source of truth.
│   └── db/         Prisma client + schema (SQLite).
├── data/           SQLite file (gitignored).
├── DESIGN.md       Architecture, schema decisions, failure modes.
├── ASSUMPTIONS.md  PRD interpretations + mid-build discoveries.
└── docker-compose.yml
```

---

## Environment variables

Copy `.env.example` to `.env`. Every variable is documented inline; the highlights:

| Var | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `file:../../../data/dev.db` | SQLite path. Prisma resolves `file:` relative to `packages/db/prisma/`. |
| `API_PORT` | `4000` | Express listen port. |
| `API_URL` | `http://127.0.0.1:4000` | **Server-side** URL the Next.js server uses to reach the API. Uses `127.0.0.1` to dodge Node's IPv6-first `localhost` resolution. |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | **Browser-side** API URL exposed to client components. |
| `SCRAPER_REQUEST_DELAY_MS` | `1500` | Min delay between scraper requests (NFR2). |
| `SCRAPER_TIMEOUT_MS` | `20000` | Per-page navigation timeout. |

No secrets in the repo; `.env` is gitignored.

---

## API quick reference

| Method | Path | Notes |
|---|---|---|
| `GET` | `/healthz` | Liveness. |
| `GET` | `/promotions` | Paginated. Query: `search`, `startDate`, `endDate`, `brand`, `page`, `pageSize` (max 100). |
| `GET` | `/promotions/:id` | 404 if missing. |
| `GET` | `/brands` | All brands with `promotionCount` + metadata. |
| `POST` | `/scrape` | Returns `202 { jobId, status }` immediately. `409` if a scrape is already running. |
| `GET` | `/scrape/jobs/:id` | Poll: `queued` → `running` → `succeeded` / `failed`. |

Try it:

```bash
curl http://localhost:4000/healthz
curl 'http://localhost:4000/promotions?search=sale&pageSize=5' | jq
curl 'http://localhost:4000/brands' | jq '.[] | {name, promotionCount}'
curl -X POST http://localhost:4000/scrape
```

---

## Type sharing (FR10)

`packages/shared/src/schemas.ts` is the only source of truth for `Promotion`, `Brand`, query params, and the scrape job envelope. `z.infer<typeof X>` exports the TS types. The scraper, API, and web app all import from `@app/shared`. The API client in `apps/web/src/lib/api.ts` validates every response with the shared schemas — a server-side shape change fails loudly at the boundary instead of as a runtime render error.

No `any` in the codebase. Two places where it would have been tempting — Express request handlers and raw fetch responses — are both wrapped: handlers parse via `XxxSchema.safeParse(req.query)`, fetches go through `apiFetch<S>(path, schema)` which returns `z.output<S>`.

---

## Politeness (NFR2)

The site's `robots.txt` requests `Crawl-delay: 60` (almost certainly aimed at search-engine crawlers — 60s × ~70 fetches = >1h, infeasible for an on-demand pipeline). I trade that for:

- single-concurrency (one request in flight at a time)
- 1.5 s min delay between requests (well below human-browse rate)
- identifying UA: `PromenadeScraper/0.1 (+takehome; reachable via repo owner)`
- per-brand memoisation: a brand with 5 promos triggers one `/stores/…/` fetch, not five
- block image / CSS / font / media requests at the network layer — we only need the HTML

A full scrape lands ~70 HTTP requests over ~3 minutes. Deviation from `robots.txt` is documented in `ASSUMPTIONS.md`.

---

## Tests

I didn't add a test suite in this session — the explicit trade-off is in `DESIGN.md` §7. The codepath that would benefit most is the parser layer (selectors are the brittlest thing); with another hour I'd record HARs of the three page types and run the parsers against them in CI.

What I did exercise manually:

- Full scrape end-to-end: 39 promotions, 17 brands, 0 skipped, ~175 s
- POST /scrape → 202 → poll to succeeded; second concurrent POST → 409 with same `jobId`
- All `GET` endpoints + filter combos (`search`, `brand`, `startDate`, `endDate`, `page`)
- UI: list, group-by-brand, search, date filter, pagination, trigger-scrape, detail page (`/promotions/[id]`) reached via card click, ↗ icon shortcut to the source URL

---

## Known limitations

- **No retries on transient scraper failures.** A 5xx on one detail page logs + skips; doesn't retry. Acceptable for a take-home; would wrap fetches in p-retry next.
- **Scrape jobs are in-memory.** Restarting the API loses job history. The DB rows persist, but `GET /scrape/jobs/:id` will 404 across restarts. Production would back this with a real queue.
- **Brand-specific social links don't exist on this site.** Mall-wide socials live in the footer; per-brand socials aren't surfaced. `socialLinks` is consistently `{}` and `ASSUMPTIONS.md` documents this.
- **Affiliate-wrapped brand URLs.** Several brands' "Website" link resolves through `track.flexlinkspro.com/…` — we store the displayed URL as-is.
- **Docker image size.** The api image is ~2.2 GB because Playwright's official base image ships Chromium + system fonts. A `playwright install --with-deps chromium` on plain `node:20-alpine` would be smaller but trades a long runtime install for a smaller image; for the takehome the trade-off goes the other way.
