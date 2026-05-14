import Link from "next/link";
import type { Promotion } from "@app/shared";
import { formatEndsAt } from "@/lib/format";

interface Props {
  promotion: Promotion;
  /** When true, omit the brand line (grouped-by-brand view already shows it above). */
  hideBrand?: boolean;
}

/**
 * Two click targets on every card:
 *   1. Body click  -> /promotions/[id] (our detail page)
 *   2. ↗ icon click -> the canonical URL on the source site (new tab)
 *
 * The external-link <a> is a *sibling* of the body <Link>, not a child, so
 * clicks on the icon don't bubble through the Link. The icon is absolutely
 * positioned on top of the card; the Link fills the rest.
 *
 * This reconciles the brief's two related requirements: cards must "link to
 * original" (the ↗) AND a "detail click-through" is offered as bonus
 * (the card body).
 */
export function PromotionCard({ promotion, hideBrand }: Props) {
  return (
    <div className="group relative overflow-hidden rounded-lg border border-black/10 bg-white shadow-sm transition hover:shadow-md dark:border-white/10 dark:bg-neutral-900">
      <Link
        href={`/promotions/${promotion.id}`}
        className="flex flex-col"
        aria-label={`View details for ${promotion.name}`}
      >
        <div className="aspect-4/3 w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800">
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
      </Link>

      <a
        href={promotion.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open ${promotion.name} on the source site`}
        title="View on source site"
        className="absolute right-2 top-2 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-neutral-700 shadow-sm backdrop-blur-sm transition hover:bg-white hover:text-blue-600 dark:bg-neutral-900/80 dark:text-neutral-200 dark:hover:bg-neutral-800"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-3.5 w-3.5"
          aria-hidden="true"
        >
          <path d="M7 17 17 7" />
          <path d="M7 7h10v10" />
        </svg>
      </a>
    </div>
  );
}
