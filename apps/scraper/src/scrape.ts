/**
 * Three-stage walk:
 *   1. Fetch /sales/                  -> listing rows
 *   2. Fetch /directory/              -> storeId -> store URL map
 *   3. For each row:
 *        - fetch /deals/{id}/         -> description
 *        - fetch /stores/{id}-slug/   -> brand metadata (memoized per brand)
 *
 * Politeness (NFR2):
 *   - Single-concurrency, fixed delay between requests
 *   - Custom UA so the source can identify (and block) us
 *   - Brand-page memoization: a brand with 5 promos is fetched once
 *
 * Resilience (NFR5):
 *   - Each per-row failure is logged and skipped, never thrown out of runScrape().
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import {
  SCRAPER_USER_AGENT,
  SOURCE_BASE_URL,
  SOURCE_PORTAL,
  type Brand,
  type Promotion,
  type ScrapeJobStats,
} from "@app/shared";
import { oadateToDate } from "./oadate.js";
import {
  parseBrandPage,
  parseDealDetail,
  parseDirectory,
  parseListing,
  type BrandPageData,
} from "./parsers.js";
import { upsertBrand, upsertPromotion } from "./persist.js";
import { log } from "./logger.js";

const SALES_URL = `${SOURCE_BASE_URL}/sales/`;
const DIRECTORY_URL = `${SOURCE_BASE_URL}/directory/`;

const REQUEST_DELAY_MS = Number(process.env.SCRAPER_REQUEST_DELAY_MS ?? 1500);
const TIMEOUT_MS = Number(process.env.SCRAPER_TIMEOUT_MS ?? 20000);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface PaceState {
  lastFetchAt: number;
}

/** Enforce min delay between page navigations. NFR2. */
async function paced<T>(state: PaceState, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const wait = state.lastFetchAt + REQUEST_DELAY_MS - now;
  if (wait > 0) await sleep(wait);
  try {
    return await fn();
  } finally {
    state.lastFetchAt = Date.now();
  }
}

async function gotoOrThrow(page: Page, url: string): Promise<void> {
  const res = await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: TIMEOUT_MS,
  });
  if (!res) throw new Error(`navigation returned no response for ${url}`);
  if (!res.ok())
    throw new Error(`HTTP ${res.status()} for ${url}`);
}

async function fetchBrand(
  page: Page,
  pace: PaceState,
  storeId: string,
  storeUrl: string,
  fallbackName: string,
): Promise<Brand> {
  try {
    await paced(pace, () => gotoOrThrow(page, storeUrl));
    const data: BrandPageData = await parseBrandPage(page);
    return {
      id: storeId,
      name: data.name || fallbackName,
      sourceUrl: storeUrl,
      websiteUrl: data.websiteUrl,
      hours: data.hours,
      socialLinks: {}, // Per ASSUMPTIONS.md: brand-specific socials don't live on this site.
      brandFetchFailedAt: null,
    };
  } catch (err) {
    log.warn("brand fetch failed; keeping minimal record", {
      storeId,
      storeUrl,
      error: err instanceof Error ? err.message : String(err),
    });
    return {
      id: storeId,
      name: fallbackName,
      sourceUrl: storeUrl,
      websiteUrl: null,
      hours: [],
      socialLinks: {},
      brandFetchFailedAt: new Date().toISOString(),
    };
  }
}

export interface ScrapeOptions {
  /** When true, skips re-fetching a detail page if the promotion already exists. */
  reuseExistingDescription?: boolean;
}

export async function runScrape(_opts: ScrapeOptions = {}): Promise<ScrapeJobStats> {
  const t0 = Date.now();
  const pace: PaceState = { lastFetchAt: 0 };

  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  let page: Page | null = null;

  const stats = {
    promotionsScraped: 0,
    brandsScraped: 0,
    skipped: 0,
    durationMs: 0,
  };

  try {
    log.info("scrape start", { sourcePortal: SOURCE_PORTAL });

    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({
      userAgent: SCRAPER_USER_AGENT,
      // Block images/fonts/css - we only need HTML for parsing. Faster + lighter on the source.
      javaScriptEnabled: true,
    });
    await context.route("**/*", (route) => {
      const t = route.request().resourceType();
      if (t === "image" || t === "stylesheet" || t === "font" || t === "media")
        return route.abort();
      return route.continue();
    });
    // esbuild (used by tsx) injects a __name() helper around named functions for
    // stack-trace readability. When Playwright serializes our parser functions to
    // run them in the browser, the helper itself doesn't travel — so we stub it
    // here as a no-op before any page.evaluate() runs.
    await context.addInitScript(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).__name = (fn: unknown) => fn;
    });
    page = await context.newPage();

    // Stage 1: listing
    await paced(pace, () => gotoOrThrow(page!, SALES_URL));
    const rows = await parseListing(page);
    log.info("listing parsed", { count: rows.length });

    // Stage 2: directory map
    await paced(pace, () => gotoOrThrow(page!, DIRECTORY_URL));
    const directory = await parseDirectory(page);
    log.info("directory parsed", { storeCount: directory.size });

    // Stage 3: walk each row
    const brandCache = new Map<string, Brand>();
    const scrapedAt = new Date().toISOString();

    for (const row of rows) {
      try {
        // 3a: detail page for description
        let description: string | null = null;
        try {
          await paced(pace, () => gotoOrThrow(page!, row.dealUrl));
          const detail = await parseDealDetail(page);
          description = detail.description;
        } catch (err) {
          log.warn("detail fetch failed; using null description", {
            dealId: row.dealId,
            dealUrl: row.dealUrl,
            error: err instanceof Error ? err.message : String(err),
          });
        }

        // 3b: brand (memoized per storeId)
        let brand = brandCache.get(row.storeId);
        if (!brand) {
          const storeUrl = directory.get(row.storeId);
          if (storeUrl) {
            brand = await fetchBrand(
              page,
              pace,
              row.storeId,
              storeUrl,
              row.brandName,
            );
          } else {
            // No directory entry — store enough so the promotion still attaches.
            log.warn("storeId not in directory map; brand metadata unknown", {
              storeId: row.storeId,
              brandName: row.brandName,
            });
            brand = {
              id: row.storeId,
              name: row.brandName,
              sourceUrl: `${SOURCE_BASE_URL}/stores/${row.storeId}/`,
              websiteUrl: null,
              hours: [],
              socialLinks: {},
              brandFetchFailedAt: new Date().toISOString(),
            };
          }
          brandCache.set(row.storeId, brand);
          await upsertBrand(brand);
          stats.brandsScraped += 1;
        }

        const promo: Promotion = {
          id: row.dealId,
          name: row.name,
          description,
          imageUrl: row.imageUrl,
          startsAt: oadateToDate(row.startOaDate)?.toISOString() ?? null,
          endsAt: oadateToDate(row.endOaDate)?.toISOString() ?? null,
          sourceUrl: row.dealUrl,
          sourcePortal: SOURCE_PORTAL,
          scrapedAt,
          brand,
        };

        await upsertPromotion(promo);
        stats.promotionsScraped += 1;
      } catch (err) {
        log.error("row failed; skipping", {
          dealId: row.dealId,
          dealUrl: row.dealUrl,
          error: err instanceof Error ? err.message : String(err),
        });
        stats.skipped += 1;
      }
    }
  } finally {
    if (page) await page.close().catch(() => {});
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }

  stats.durationMs = Date.now() - t0;
  log.info("scrape done", stats);
  return stats;
}
