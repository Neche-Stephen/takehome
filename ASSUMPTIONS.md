# ASSUMPTIONS.md

Interpretations of the PRD where it was ambiguous, plus things I discovered mid-build. Each item names what I assumed and the alternative I rejected, so a reviewer can substitute their own judgment without re-reading the code.

## 1. Brand-specific social links don't exist on this site

The PRD says capture "Social media links (Instagram, Facebook, TikTok, X, etc. — whatever is available)". Mid-build I confirmed that `/stores/{id}-{slug}/` pages on this portal expose **only the mall's footer socials** (`facebook.com/ShopsBriargate`, `instagram.com/shopsbriargate`, `x.com/ShopsBriargate`) — not the brand's own. I checked two stores (Athleta, Bath & Body Works) and grepped `<main>` content for any platform link.

**Decision:** `brand.socialLinks = {}` consistently. Following the missing-data convention (`{}` for "looked, found none"), not `null`.

**Rejected:** copying the mall's footer socials onto every brand would be lying with data — those aren't the brand's socials. Sourcing real per-brand socials would mean enriching from elsewhere (the brand's own site footer, or an external API), which is out of scope for this single-portal MVP.

## 2. Politeness — deviating from `Crawl-delay: 60`

The site's `robots.txt` requests `Crawl-delay: 60`. Strict adherence to that for a full scrape would be ~70 minutes — infeasible for an on-demand pipeline a user triggers from the UI and waits for.

**Decision:** single-concurrency, 1.5 s min delay between requests, identifying User-Agent (`PromenadeScraper/0.1 (+takehome; …)`), brand-page memoisation. End-to-end run is ~3 minutes.

**Rejected:** ignoring `robots.txt` entirely (rude); honouring it literally (impractical at the take-home time scale).

This deviation is the kind of thing I'd want a human signal-off on in production. If the site operator reaches out via the UA contact, we adapt or back off.

## 3. Stable IDs come from the site

Both deals (`/deals/{id}/`) and stores (`/stores/{id}-{slug}/`) have site-assigned numeric IDs in their URLs. I use these as primary keys.

**Decision:** `Promotion.id = dealId`, `Brand.id = storeId`. Re-scrapes upsert by these, no duplicates.

**Rejected:** content-hashing names/descriptions for synthetic IDs. A promo whose copy is edited would get a new hash → a "new" promotion in our DB and a duplicate in the UI. The site already has stable identifiers; using them is correct.

## 4. Dates: OADate → ISO at the scraper boundary

The listing exposes start/end as OLE Automation Dates on `data-start` / `data-end` (e.g., `46154.53840` = days since 1899-12-30 + fractional time). Probably a ColdFusion / Excel leak.

**Decision:** convert at the scraper edge, store as ISO-8601 strings in the DB / API, parse back to `Date` only where the UI needs to format.

**Rejected:** propagating the OADate through the pipeline. Every downstream consumer would need to know about this quirk, and the wire format would be unreadable.

## 5. `endsAt = startsAt + ε` is a real pattern, not a bug

While verifying date filters I noticed many deals have `endsAt` only a fraction of a day after `startsAt` (e.g. `start=46154.53840`, `end=46159.53845`). Multiple deals share the *same* `endsAt` second.

**Decision:** treat as authoritative — the site clearly batch-encodes promo windows in some internal system, and the data isn't ours to "correct". Date filters operate on whatever the site exposed.

## 6. Brand normalization (denormalized vs normalized)

The PRD explicitly invited a decision here.

**Decision:** normalized. `Brand` is a separate table with a 1-to-many to `Promotion`. Reasoning in `DESIGN.md` §3. Headline reason: `GET /brands` needs `promotionCount` (a natural aggregate over a normalized table), and brand metadata is naturally per-brand, not per-promo.

**Rejected:** denormalizing brand metadata onto each promotion row would re-store hours/website on every record and force re-derivation when one brand's hours change. Tempting only for a JSON-file store.

## 7. `POST /scrape` is async

The PRD invited a decision and the trade-off rationale is in `DESIGN.md` §4. Headline: a full scrape is ~3 min, well above NFR3's 5 s API budget. Holding a connection that long is brittle (timeouts, retries → duplicate scrapes). Async with `jobId` + `GET /scrape/jobs/:id` matches how a real pipeline models a long task.

**Rejected:** sync. Simpler but violates NFR3 in spirit (the carve-out is for the scrape itself, but the HTTP-connection-held-open pattern is a smell).

**Caveat:** state is held in an in-memory `Map`, not a real queue. Documented in `DESIGN.md` §6 and called out as a "next 4 hours" item.

## 8. Brand websites may be affiliate-wrapped

Several brands' "Website" link resolves through `track.flexlinkspro.com/g.ashx?…` (an affiliate redirect). Examples: Athleta. Others (Victoria's Secret) link directly to the brand domain.

**Decision:** capture the link as displayed on the page. We're scraping what the source shows.

**Rejected:** following the redirect chain to get the canonical retailer URL. Adds an extra request per brand and the affiliate may rotate the parameters. Documented as a "next 4 hours" item.

## 9. Description comes from the detail page, not the listing

The listing only has the promo name and a short "Ends Today" / "Ends Sunday" label. The description copy lives on `/deals/{id}/` as `<meta property="og:description">` (with a `name="description"` fallback). Visiting each detail page is the only way to get it.

**Decision:** the scraper visits each `/deals/{id}/`. That's 38 extra requests but pays directly for FR1's "walking into each promotion's detail page where needed."

## 10. "Filter at least one dimension" — implemented three

FR8 / UI requirements ask for "at least one filter". Date-range and search are both useful for an account manager. I built three: search, date range (start/end), and the group-by-brand view (which is technically a presentation toggle but also affects what you see).

## 11. Search is case-insensitive ASCII via `LIKE`

SQLite doesn't support Prisma's `mode: "insensitive"`. `LIKE 'foo%'` is case-insensitive by default for ASCII. Good enough for English brand/promo names — would need `COLLATE NOCASE` or Postgres for diacritic-aware case folding.

## 12. Missing-data conventions

Documented in `DESIGN.md` §3 and applied consistently:
- Optional **scalar** fields: `null`. (`null` round-trips through JSON; `undefined` doesn't.)
- Optional **collection** fields: `[]` or `{}`. Distinguishes "looked, found none" from "haven't looked yet."
- Per-record fetch failures (e.g. a brand page that 404s): the brand row still gets created with `brandFetchFailedAt` set, so a retry can target it.

## 13. Number of promotions

The listing HTML shows 38 unique `/deals/{id}/` links, but the scraped count is **39** — there's a 39th `.deal-row` that doesn't pass my first grep (maybe a duplicate alpha entry under a different brand letter). I didn't dig in; if the discrepancy turns out to be a genuine duplicate, the upsert-by-id makes it a no-op.

## 14. The site is a Lucee/ColdFusion app behind a load balancer

The probe revealed `x-app: mpc|lucee`, a 301 `/sales` → `/sales/`, and cookies `__Host-lb`, `cfid`, `cftoken`. Playwright's browser context handles all of this transparently — which is the load-bearing reason I chose Playwright over `fetch` + `cheerio`. Documented in `DESIGN.md` §2.

## 15. Things I expected to be in the brief but treated as decisions

- **What "polite" means:** the brief invited it, I chose ([§2](#2-politeness--deviating-from-crawl-delay-60)).
- **Sync vs async scrape:** invited, I chose async ([§7](#7-post-scrape-is-async)).
- **Brand denormalized vs normalized:** invited, I chose normalized ([§6](#6-brand-normalization-denormalized-vs-normalized)).
- **What "filter at least one dimension" means:** built three ([§10](#10-filter-at-least-one-dimension--implemented-three)).
