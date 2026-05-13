import type { Promotion } from "@app/shared";
import { formatEndsAt } from "@/lib/format";

interface Props {
  promotion: Promotion;
  /** When true, omit the brand line (grouped-by-brand view already shows it above). */
  hideBrand?: boolean;
}

export function PromotionCard({ promotion, hideBrand }: Props) {
  return (
    <a
      href={promotion.sourceUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex flex-col overflow-hidden rounded-lg border border-black/10 bg-white shadow-sm transition hover:shadow-md dark:border-white/10 dark:bg-neutral-900"
    >
      <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800">
        {promotion.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={promotion.imageUrl}
            alt={promotion.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm text-neutral-400">
            No image
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3">
        {!hideBrand && (
          <div className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            {promotion.brand.name}
          </div>
        )}
        <div className="line-clamp-2 text-sm font-semibold text-neutral-900 dark:text-neutral-50">
          {promotion.name}
        </div>
        <div className="mt-auto pt-2 text-xs text-neutral-500 dark:text-neutral-400">
          {formatEndsAt(promotion.endsAt)}
        </div>
      </div>
    </a>
  );
}
