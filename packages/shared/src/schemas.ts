import { z } from "zod";

/**
 * Shared schemas — the single source of truth for the scraper, API, and web app.
 *
 * Conventions (matching DESIGN.md §3):
 * - Optional scalar fields use `.nullable()` (null round-trips through JSON; undefined does not).
 * - Collection fields default to `[]` / `{}` for "looked, found none". Never null.
 * - Date fields are ISO-8601 strings on the wire. Parsed to Date in the UI when needed.
 */

const IsoDateTime = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), { message: "expected ISO-8601 datetime" });

const Url = z.string().url();

/** Social platforms we look for on brand pages. Brand-specific socials are rare on this site; see ASSUMPTIONS.md. */
export const SocialLinksSchema = z
  .object({
    instagram: Url.nullable().optional(),
    facebook: Url.nullable().optional(),
    tiktok: Url.nullable().optional(),
    x: Url.nullable().optional(),
    youtube: Url.nullable().optional(),
    pinterest: Url.nullable().optional(),
    linkedin: Url.nullable().optional(),
  })
  .strict()
  .default({});

export type SocialLinks = z.infer<typeof SocialLinksSchema>;

/** A single "open" interval. Hours are an array of these so we can express multiple ranges per day. */
export const HoursIntervalSchema = z.object({
  /** Day label as scraped (e.g., "Mon", "Mon-Sat", "Sun"). Kept verbatim to avoid lossy normalization. */
  label: z.string(),
  /** 24h HH:MM (e.g., "10:00"). Null when the source didn't specify a numeric time. */
  opens: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
  closes: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
});

export type HoursInterval = z.infer<typeof HoursIntervalSchema>;

export const BrandSchema = z.object({
  /** Site-assigned store ID — stable across re-scrapes. See DESIGN.md §3. */
  id: z.string().min(1),
  name: z.string().min(1),
  /** Slug-suffixed canonical URL on the mall portal — useful for re-fetching. */
  sourceUrl: Url,
  /** Brand's external website. Often wrapped in an affiliate redirect; we store as displayed. */
  websiteUrl: Url.nullable(),
  hours: z.array(HoursIntervalSchema).default([]),
  socialLinks: SocialLinksSchema,
  /** Set when we tried to fetch the brand page but failed — null on success. */
  brandFetchFailedAt: IsoDateTime.nullable().default(null),
});

export type Brand = z.infer<typeof BrandSchema>;

export const PromotionSchema = z.object({
  /** Site-assigned deal ID from /deals/{id}/ — stable, used for upserts. */
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullable(),
  imageUrl: Url.nullable(),
  /** Promo validity. Either may be null when the source doesn't expose it. */
  startsAt: IsoDateTime.nullable(),
  endsAt: IsoDateTime.nullable(),
  /** Canonical URL on the source site. */
  sourceUrl: Url,
  /** Host of the mall portal it came from. Same value for every record in this single-portal MVP. */
  sourcePortal: z.string().min(1),
  scrapedAt: IsoDateTime,
  brand: BrandSchema,
});

export type Promotion = z.infer<typeof PromotionSchema>;

/**
 * Brand row enriched with the count of attached promotions, for GET /brands.
 * Inherits all brand metadata + an aggregate.
 */
export const BrandWithCountSchema = BrandSchema.extend({
  promotionCount: z.number().int().nonnegative(),
});

export type BrandWithCount = z.infer<typeof BrandWithCountSchema>;

/** Generic paginated envelope. */
export const PaginationSchema = z.object({
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export type Pagination = z.infer<typeof PaginationSchema>;

export const PromotionsPageSchema = z.object({
  items: z.array(PromotionSchema),
  ...PaginationSchema.shape,
});

export type PromotionsPage = z.infer<typeof PromotionsPageSchema>;

/** Query parameters accepted by GET /promotions. Coerces strings (query params are always strings on the wire). */
export const PromotionsQuerySchema = z.object({
  search: z.string().trim().min(1).max(200).optional(),
  /** Inclusive lower bound. Filters out promos that end before this. */
  startDate: IsoDateTime.optional(),
  /** Inclusive upper bound. Filters out promos that start after this. */
  endDate: IsoDateTime.optional(),
  brand: z.string().trim().min(1).max(200).optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type PromotionsQuery = z.infer<typeof PromotionsQuerySchema>;

/** Async scrape jobs. See DESIGN.md §4 for the sync-vs-async decision. */
export const ScrapeJobStatusSchema = z.enum(["queued", "running", "succeeded", "failed"]);
export type ScrapeJobStatus = z.infer<typeof ScrapeJobStatusSchema>;

export const ScrapeJobStatsSchema = z.object({
  promotionsScraped: z.number().int().nonnegative(),
  brandsScraped: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
});

export type ScrapeJobStats = z.infer<typeof ScrapeJobStatsSchema>;

export const ScrapeJobSchema = z.object({
  jobId: z.string().uuid(),
  status: ScrapeJobStatusSchema,
  startedAt: IsoDateTime.nullable(),
  finishedAt: IsoDateTime.nullable(),
  stats: ScrapeJobStatsSchema.nullable(),
  error: z.string().nullable(),
});

export type ScrapeJob = z.infer<typeof ScrapeJobSchema>;

/** Top-level API error envelope. */
export const ApiErrorSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
  details: z.unknown().optional(),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;
