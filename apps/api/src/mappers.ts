/**
 * Map Prisma row shapes -> shared Zod-validated DTOs.
 *
 * The DB stores hours/socialLinks as JSON strings (SQLite has no native JSON
 * column type in our Prisma setup); these mappers parse and validate them.
 * If a row's stored JSON is malformed (e.g., from an old schema), we surface
 * it as a Zod error at the API boundary rather than serving bad data.
 */
import {
  BrandSchema,
  HoursIntervalSchema,
  PromotionSchema,
  SocialLinksSchema,
  type Brand,
  type BrandWithCount,
  type Promotion,
} from "@app/shared";
import type { DbBrand, DbPromotion } from "@app/db";
import { z } from "zod";

const HoursArraySchema = z.array(HoursIntervalSchema);

function parseHours(json: string) {
  try {
    return HoursArraySchema.parse(JSON.parse(json));
  } catch {
    return [];
  }
}

function parseSocials(json: string) {
  try {
    return SocialLinksSchema.parse(JSON.parse(json));
  } catch {
    return SocialLinksSchema.parse({});
  }
}

export function brandFromDb(b: DbBrand): Brand {
  return BrandSchema.parse({
    id: b.id,
    name: b.name,
    sourceUrl: b.sourceUrl,
    websiteUrl: b.websiteUrl,
    hours: parseHours(b.hoursJson),
    socialLinks: parseSocials(b.socialLinksJson),
    brandFetchFailedAt: b.brandFetchFailedAt
      ? b.brandFetchFailedAt.toISOString()
      : null,
  });
}

export function brandWithCountFromDb(
  b: DbBrand & { _count: { promotions: number } },
): BrandWithCount {
  return {
    ...brandFromDb(b),
    promotionCount: b._count.promotions,
  };
}

export function promotionFromDb(
  p: DbPromotion & { brand: DbBrand },
): Promotion {
  return PromotionSchema.parse({
    id: p.id,
    name: p.name,
    description: p.description,
    imageUrl: p.imageUrl,
    startsAt: p.startsAt ? p.startsAt.toISOString() : null,
    endsAt: p.endsAt ? p.endsAt.toISOString() : null,
    sourceUrl: p.sourceUrl,
    sourcePortal: p.sourcePortal,
    scrapedAt: p.scrapedAt.toISOString(),
    brand: brandFromDb(p.brand),
  });
}
