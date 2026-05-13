import type { Brand, SocialLinks } from "@app/shared";
import { formatHours } from "@/lib/format";

interface Props {
  brand: Brand;
  promotionCount?: number;
}

const SOCIAL_LABELS: Record<keyof SocialLinks, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  x: "X",
  youtube: "YouTube",
  pinterest: "Pinterest",
  linkedin: "LinkedIn",
};

export function BrandHeader({ brand, promotionCount }: Props) {
  const socialEntries = Object.entries(brand.socialLinks).filter(
    (entry): entry is [keyof SocialLinks, string] => typeof entry[1] === "string" && entry[1].length > 0,
  );

  return (
    <div className="border-b border-black/10 pb-3 dark:border-white/10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-50">
          {brand.name}
          {typeof promotionCount === "number" && (
            <span className="ml-2 text-xs font-normal text-neutral-500">
              ({promotionCount} {promotionCount === 1 ? "promo" : "promos"})
            </span>
          )}
        </h2>
        {brand.websiteUrl && (
          <a
            href={brand.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            Visit website →
          </a>
        )}
      </div>

      <div className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
        {formatHours(brand.hours)}
      </div>

      {socialEntries.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-2 text-xs">
          {socialEntries.map(([platform, url]) => (
            <a
              key={platform}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded bg-neutral-100 px-2 py-0.5 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
            >
              {SOCIAL_LABELS[platform]}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
