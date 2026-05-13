/**
 * Typed API client. Every fetched payload is validated against the shared
 * Zod schemas before being returned — if the API changes shape, the UI fails
 * loudly here rather than later with a render-time TypeError.
 */
import {
  BrandWithCountSchema,
  PromotionSchema,
  PromotionsPageSchema,
  ScrapeJobSchema,
  type BrandWithCount,
  type Promotion,
  type PromotionsPage,
  type PromotionsQuery,
  type ScrapeJob,
} from "@app/shared";
import { z } from "zod";

const API_URL =
  process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

async function apiFetch<S extends z.ZodTypeAny>(
  path: string,
  schema: S,
  init?: RequestInit,
): Promise<z.output<S>> {
  const url = `${API_URL}${path}`;
  const res = await fetch(url, {
    ...init,
    // Server components: never cache promo data — re-scrapes invalidate it.
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ApiClientError(res.status, `${res.status} ${res.statusText}: ${text || url}`);
  }
  const body: unknown = await res.json();
  return schema.parse(body) as z.output<S>;
}

export class ApiClientError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "ApiClientError";
  }
}

function buildQuery(query: Partial<PromotionsQuery>): string {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.brand) params.set("brand", query.brand);
  if (query.startDate) params.set("startDate", query.startDate);
  if (query.endDate) params.set("endDate", query.endDate);
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));
  const s = params.toString();
  return s ? `?${s}` : "";
}

export function getPromotions(query: Partial<PromotionsQuery>): Promise<PromotionsPage> {
  return apiFetch(`/promotions${buildQuery(query)}`, PromotionsPageSchema);
}

export function getPromotion(id: string): Promise<Promotion> {
  return apiFetch(`/promotions/${encodeURIComponent(id)}`, PromotionSchema);
}

export function getBrands(): Promise<BrandWithCount[]> {
  return apiFetch(`/brands`, z.array(BrandWithCountSchema));
}

export function postScrape(): Promise<ScrapeJob> {
  return apiFetch(`/scrape`, ScrapeJobSchema, { method: "POST", cache: "no-store" });
}

export function getScrapeJob(jobId: string): Promise<ScrapeJob> {
  return apiFetch(`/scrape/jobs/${encodeURIComponent(jobId)}`, ScrapeJobSchema);
}
