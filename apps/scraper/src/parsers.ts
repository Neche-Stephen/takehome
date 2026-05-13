/**
 * HTML parsers for the four page types we walk.
 *
 * We use Playwright's `page.evaluate()` to extract data inside the browser
 * context — same engine that ran the page, so selectors behave the same way
 * as DevTools. No separate HTML parser dependency.
 *
 * Each parser is pure data extraction; orchestration lives in scrape.ts.
 */
import type { Page } from "playwright";
import { SOURCE_BASE_URL } from "@app/shared";

/** Row pulled off the listing page. We still need to enrich with detail + brand. */
export interface ListingRow {
  dealId: string;
  dealUrl: string;
  name: string;
  imageUrl: string | null;
  brandName: string;
  storeId: string;
  startOaDate: string | null;
  endOaDate: string | null;
}

export async function parseListing(page: Page): Promise<ListingRow[]> {
  return page.$$eval(".deal-row", (rows, baseUrl) => {
    const out: Array<{
      dealId: string;
      dealUrl: string;
      name: string;
      imageUrl: string | null;
      brandName: string;
      storeId: string;
      startOaDate: string | null;
      endOaDate: string | null;
    }> = [];

    for (const row of rows) {
      const link = row.querySelector("a[href^='/deals/']") as HTMLAnchorElement | null;
      const href = link?.getAttribute("href") ?? "";
      const idMatch = href.match(/^\/deals\/(\d+)\//);
      if (!idMatch) continue;
      const dealId = idMatch[1];
      if (!dealId) continue;

      const major = row.querySelector(".deal-meta .major");
      const minors = row.querySelectorAll(".deal-meta .minor");
      const brandEl = minors[minors.length - 1]; // last .minor is the brand name
      const img = row.querySelector(".deal-image img") as HTMLImageElement | null;
      const storeId = row.getAttribute("data-store-id") ?? "";

      const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? "";

      out.push({
        dealId,
        dealUrl: new URL(href, baseUrl).toString(),
        name: text(major),
        imageUrl: img?.getAttribute("src") ?? null,
        brandName: text(brandEl),
        storeId,
        startOaDate: row.getAttribute("data-start"),
        endOaDate: row.getAttribute("data-end"),
      });
    }
    return out;
  }, SOURCE_BASE_URL);
}

/** Map of storeId -> canonical /stores/{id}-{slug}/ URL on the mall portal. */
export async function parseDirectory(page: Page): Promise<Map<string, string>> {
  const entries: Array<[string, string]> = await page.$$eval(
    "a[href^='/stores/']",
    (anchors, baseUrl) => {
      const seen = new Map<string, string>();
      for (const a of anchors) {
        const href = (a as HTMLAnchorElement).getAttribute("href") ?? "";
        const m = href.match(/^\/stores\/(\d+)-[^/]+\/?$/);
        if (!m) continue;
        const id = m[1];
        if (!id || seen.has(id)) continue;
        seen.set(id, new URL(href, baseUrl).toString());
      }
      return Array.from(seen.entries());
    },
    SOURCE_BASE_URL,
  );
  return new Map(entries);
}

export interface DealDetail {
  description: string | null;
}

export async function parseDealDetail(page: Page): Promise<DealDetail> {
  return page.evaluate(() => {
    const meta =
      document
        .querySelector('meta[property="og:description"]')
        ?.getAttribute("content") ??
      document
        .querySelector('meta[name="description"]')
        ?.getAttribute("content") ??
      null;
    const cleaned = meta?.trim();
    return { description: cleaned && cleaned.length > 0 ? cleaned : null };
  });
}

export interface BrandPageData {
  name: string;
  websiteUrl: string | null;
  hours: Array<{ label: string; opens: string | null; closes: string | null }>;
}

export async function parseBrandPage(page: Page): Promise<BrandPageData> {
  return page.evaluate(() => {
    const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? "";

    // Brand name: prefer h1, fallback to og:title.
    const h1 = document.querySelector("h1");
    const ogTitle = document
      .querySelector('meta[property="og:title"]')
      ?.getAttribute("content");
    const name = text(h1) || (ogTitle?.trim() ?? "");

    // Website: <dt>Website:</dt> + <dd><a href>
    let websiteUrl: string | null = null;
    const dts = Array.from(document.querySelectorAll(".link-item dt"));
    for (const dt of dts) {
      if (/website/i.test(dt.textContent ?? "")) {
        const dd = dt.parentElement?.querySelector("dd a") as
          | HTMLAnchorElement
          | null;
        if (dd?.href) {
          websiteUrl = dd.href;
          break;
        }
      }
    }

    // Hours: .hours-item .opening-hours li -> label span + value span
    const hours: Array<{
      label: string;
      opens: string | null;
      closes: string | null;
    }> = [];
    const items = Array.from(
      document.querySelectorAll(".hours-item .opening-hours li"),
    );
    for (const li of items) {
      const labelEl = li.querySelector(".label");
      const valueEl = li.querySelector(".value");
      const label = text(labelEl).replace(/:\s*$/, "").trim();
      const times = valueEl?.querySelectorAll("time[datetime]");
      const opens = times?.[0]?.getAttribute("datetime") ?? null;
      const closes = times?.[1]?.getAttribute("datetime") ?? null;
      // Normalize "HH:MM" — site already gives 24h.
      const normalize = (t: string | null) => {
        if (!t) return null;
        const m = t.match(/^(\d{1,2}):(\d{2})/);
        if (!m) return null;
        const hours = m[1]?.padStart(2, "0");
        return `${hours}:${m[2]}`;
      };
      hours.push({ label, opens: normalize(opens), closes: normalize(closes) });
    }

    return { name, websiteUrl, hours };
  });
}
