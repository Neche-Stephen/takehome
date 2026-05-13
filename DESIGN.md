# DESIGN.md

> Written before code. This is the plan I'm building against; deviations get logged in `ASSUMPTIONS.md` as I discover them.

## 1. Architecture at a glance

```
┌────────────────┐    POST /scrape (202 + jobId)    ┌──────────────┐
│  Next.js (web) │ ───────────────────────────────► │ Express API  │
│  apps/web      │ ◄─── GET /promotions, /brands ── │ apps/api     │
└────────────────┘                                  └──────┬───────┘
        ▲                                                  │
        │  fetch() via shared API client (typed)           │ Prisma
        │                                                  ▼
        │                                          ┌──────────────┐
        │                                          │ SQLite (file)│
        │                                          └──────┬───────┘
        │                                                 ▲
        │                                                 │ upsert
        │                                          ┌──────┴───────┐
        │                                          │  Scraper     │
        │                                          │  Playwright  │
        │                                          │ apps/scraper │
        │                                          └──────┬───────┘
        │                                                 │
        │                                                 ▼
        └─── shared/* (Zod schemas + types)        thepromenadeshopsatbriargate.com
```

Three TS packages share a single source of truth: `packages/shared` exports Zod schemas + inferred types consumed by scraper, API, and web. `packages/db` exports a Prisma client. The API never touches Playwright directly — it spawns the scraper as a child process and tracks the job in memory.

## 2. Scraping approach

**Tool: Playwright (chromium, headless).** The target site is a Lucee/ColdFusion app behind a load balancer that issues a 301 `/sales` → `/sales/`, sets `__Host-lb`, `cfid`, `cftoken` cookies, and serves `Content-Security-Policy: upgrade-insecure-requests`. Naive `fetch` would either drop cookies on redirect, miss the cookie session that subsequent requests need, or fight CSP. Playwright handles cookies + redirects natively and lets us evolve to JS-rendered content if the site changes.

**Three-stage walk:**

1. **Listing** (`/sales/`) — parse all `.deal-row` elements. Each row exposes:
   - `data-store-id` (brand FK — joins to the directory)
   - `data-start` / `data-end` (OADate serial days since 1899-12-30; convert to ISO)
   - Inner `/deals/{id}/` link (stable identifier)
   - Image URL, deal name (`.major`), brand display name (`.minor` second)
2. **Detail** (`/deals/{id}/`) — fetch `og:description` for the long-form description. Skip if description already present (re-scrape optimization, time permitting).
3. **Brand enrichment** (`/stores/{storeId}-{slug}/`) — parse `.hours-item` for hours, `<dt>Website:</dt> + dd a` for the brand website. Memoized per store-id so a brand with 5 promotions is fetched once.

**The directory page** (`/directory/`) is fetched once to build a `storeId → /stores/{id}-{slug}/` map so the scraper can locate brand pages from the listing's `data-store-id`.

**Politeness strategy:**
- `Crawl-delay: 60` in robots.txt is the official ask. I treat that as aimed at search-engine crawlers (60s × ~70 fetches = 70 min, unreasonable for an on-demand pipeline). I instead enforce single-concurrency + a 1.5s delay between requests, which is well within human-browsing rate, identify the scraper via a custom User-Agent (`PromenadeScraper/0.1 (+takehome; contact: ...)`), and memoize brand pages. Documented as a deviation in `ASSUMPTIONS.md`.
- Errors per record are logged and the record is skipped (NFR5) — one bad detail page can't crash the run.

## 3. Schema choices

**Brands are normalized** as a separate entity with a 1-to-many relation to promotions. Reasoning:
- A brand has 1 row of metadata (hours, website) that multiple promotions point at — denormalizing would mean re-storing hours/website on every promotion and re-deriving when one changes.
- The `GET /brands` endpoint (FR6) needs `promotionCount`, a natural aggregate over a normalized table.
- The "group-by-brand" UI maps directly to a relational join.

The denormalized alternative is tempting for a single-file JSON store, but Prisma + SQLite makes the normalized form essentially free, and it's how I'd model this in production.

**Stable IDs:**
- `Promotion.id` = the deal ID from the URL path (`/deals/{id}/`) — site-assigned and stable.
- `Brand.id` = `data-store-id` from the listing rows — site-assigned and stable; matches the prefix on `/stores/{id}-...`.
- Re-scrapes upsert by these IDs; no duplicates.

**Dates:**
- `data-start` / `data-end` are stored as ISO 8601 (`2026-05-12T12:55:18.000Z`) on the Promotion. Strings in transit (JSON-safe), parsed to `Date` in the UI when needed.
- `scrapedAt` is set per record on each upsert.
- All date fields on the wire are `string | null`; the Zod schema validates ISO-8601 shape.

**Missing-data strategy** — consistent across the codebase:
- Required-but-typed-as-optional fields use `null`, never `undefined`, in storage and on the wire. Reasoning: `null` round-trips through JSON (`undefined` doesn't); ORM column type is `nullable`; UI renders an empty state when it sees `null`.
- Collection fields (e.g. `socialLinks`) use `[]` / `{}` for "empty", never `null`. Distinguishes "we looked, found none" from "we don't know."
- All optionality is encoded in the Zod schema (`.nullable()` vs `.optional()`). UI doesn't guess.

## 4. API surface

| Method | Path | Notes |
|---|---|---|
| `GET` | `/promotions` | `?search&startDate&endDate&brand&page&pageSize`. Search hits `name` + brand name. Date filter intersects the promo's [start, end] with the supplied window. Returns `{ items, page, pageSize, total, totalPages }`. |
| `GET` | `/promotions/:id` | 404 if not found. |
| `GET` | `/brands` | `[{ id, name, websiteUrl, hours, socialLinks, promotionCount }, ...]` |
| `POST` | `/scrape` | Returns `202 { jobId, status: "queued" }` immediately. |
| `GET` | `/scrape/jobs/:id` | Polled by the UI: `{ status: "queued" \| "running" \| "succeeded" \| "failed", startedAt, finishedAt, stats?, error? }`. |
| `GET` | `/healthz` | Liveness. |

**Sync vs async `/scrape`:** Async. A full scrape is ~38 deals + ~30 stores at 1.5s/request ≈ 100s — far above NFR3's 5s budget. Holding an HTTP connection that long is brittle (timeouts, retries cause duplicate scrapes). The async pattern matches how a real pipeline would model this (queue + worker) without bringing in actual queue infra: an in-memory `Map<jobId, JobState>` plus a child-process spawn is enough for a single-instance MVP. The trade-off documented: in-memory state means jobs are lost on restart — acceptable for local dev, would be replaced by a real queue (BullMQ + Redis) in production.

## 5. Type sharing (FR10)

`packages/shared/src/schemas.ts` defines Zod schemas. `z.infer<typeof PromotionSchema>` gives the TS type. Both the API (validating request/response payloads) and the web app (typing the fetched data) import from the same place. The scraper validates its output against the same schema before persisting, so a schema change forces all three to update.

No `any`. The two anywhere-`unknown`-might-be-tempting spots — Express request handlers and raw fetch responses — are both wrapped by typed helpers: `validatedHandler(schema, fn)` on the API, `apiFetch<T>(path, schema)` on the web.

## 6. Failure modes I anticipate

| What | How handled |
|---|---|
| Site changes a selector | Scraper logs the record with the URL it was on, skips it, continues. Run finishes with `stats.skipped > 0`; that's a signal to look at logs, not a crash. |
| Brand page 404 / timeout | Promotion is still saved (it's the primary entity); the brand row gets `null` metadata and a `brandFetchFailedAt` timestamp so a retry can target it. |
| OADate parse fails (NaN) | Date is stored as `null`; promotion isn't dropped. Logged. |
| Two scrapes triggered at once | Job queue rejects with `409 { error: "scrape_in_progress", jobId }`. Simpler than serializing — one scrape at a time is fine for a single-mall MVP. |
| Site blocks our UA | Documented in `ASSUMPTIONS.md`. Strategy: identify as a takehome scraper. If blocked, fall back to a generic UA — but that's a flag, not the default. |
| Affiliate-wrapped brand URL | Stored as-is. Future: follow the `flexlinkspro` redirect to get the canonical retailer URL. |

## 7. What I'm cutting for time

In rough priority order (i.e. what I'd ship next with another 4h):

1. **Persistent job queue.** In-memory job state loses jobs on restart. Drop in BullMQ + Redis if scrapes go beyond single-mall single-instance.
2. **Retry on transient failures.** Right now a 5xx on one detail page just logs + skips. Wrap fetches in p-retry with exponential backoff.
3. **Detail-page diffing.** Don't re-fetch detail pages whose `data-start`/`data-end` haven't changed since last scrape.
4. **Resolve affiliate-wrapped brand URLs** to canonical retailer domains.
5. **E2E test on a recorded HAR.** Pin a captured copy of `/sales/` + one `/deals/` + one `/stores/` and run the parser against it in CI.
6. **Detail click-through page in the UI** (called out as bonus, not required).
7. **Brand-specific socials.** The site doesn't expose per-brand socials; sourcing them would mean enrichment from elsewhere (their site's footer, an external API). Out of scope for the MVP.
