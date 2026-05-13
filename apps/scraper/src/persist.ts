/**
 * Persistence boundary. Each upsert validates against the Zod schemas before
 * touching the DB, so a parser bug surfaces as a Zod error rather than a
 * silently-bad row.
 */
import { prisma } from "@app/db";
import {
  BrandSchema,
  PromotionSchema,
  type Brand,
  type Promotion,
} from "@app/shared";

export async function upsertBrand(input: Brand): Promise<void> {
  const brand = BrandSchema.parse(input);
  await prisma.brand.upsert({
    where: { id: brand.id },
    update: {
      name: brand.name,
      sourceUrl: brand.sourceUrl,
      websiteUrl: brand.websiteUrl,
      hoursJson: JSON.stringify(brand.hours),
      socialLinksJson: JSON.stringify(brand.socialLinks),
      brandFetchFailedAt: brand.brandFetchFailedAt
        ? new Date(brand.brandFetchFailedAt)
        : null,
    },
    create: {
      id: brand.id,
      name: brand.name,
      sourceUrl: brand.sourceUrl,
      websiteUrl: brand.websiteUrl,
      hoursJson: JSON.stringify(brand.hours),
      socialLinksJson: JSON.stringify(brand.socialLinks),
      brandFetchFailedAt: brand.brandFetchFailedAt
        ? new Date(brand.brandFetchFailedAt)
        : null,
    },
  });
}

export async function upsertPromotion(input: Promotion): Promise<void> {
  const p = PromotionSchema.parse(input);
  await prisma.promotion.upsert({
    where: { id: p.id },
    update: {
      name: p.name,
      description: p.description,
      imageUrl: p.imageUrl,
      startsAt: p.startsAt ? new Date(p.startsAt) : null,
      endsAt: p.endsAt ? new Date(p.endsAt) : null,
      sourceUrl: p.sourceUrl,
      sourcePortal: p.sourcePortal,
      scrapedAt: new Date(p.scrapedAt),
      brandId: p.brand.id,
    },
    create: {
      id: p.id,
      name: p.name,
      description: p.description,
      imageUrl: p.imageUrl,
      startsAt: p.startsAt ? new Date(p.startsAt) : null,
      endsAt: p.endsAt ? new Date(p.endsAt) : null,
      sourceUrl: p.sourceUrl,
      sourcePortal: p.sourcePortal,
      scrapedAt: new Date(p.scrapedAt),
      brandId: p.brand.id,
    },
  });
}
