import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiClientError, getPromotion } from "@/lib/api";
import { BrandHeader } from "@/components/BrandHeader";
import { formatDateRange, formatEndsAt } from "@/lib/format";

interface Props {
  params: Promise<{ id: string }>;
}

/**
 * Detail click-through (FR-bonus). Reached from PromotionCard's body click.
 * The ↗ icon on the card is a separate path straight to the source — this
 * page is the one with the full description and brand block.
 */
export default async function PromotionDetail({ params }: Props) {
  const { id } = await params;

  let promo;
  try {
    promo = await getPromotion(id);
  } catch (e) {
    if (e instanceof ApiClientError && e.status === 404) notFound();
    throw e;
  }

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
      <nav className="mb-4 text-sm">
        <Link
          href="/"
          className="text-neutral-600 hover:text-neutral-900 hover:underline dark:text-neutral-400 dark:hover:text-neutral-100"
        >
          ← Back to all promotions
        </Link>
      </nav>

      <article className="overflow-hidden rounded-xl border border-black/10 bg-white shadow-sm dark:border-white/10 dark:bg-neutral-900">
        {promo.imageUrl ? (
          <div className="aspect-16/9 w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={promo.imageUrl}
              alt={promo.name}
              className="h-full w-full object-cover"
            />
          </div>
        ) : null}

        <div className="flex flex-col gap-4 p-6">
          <header className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                {promo.brand.name}
              </div>
              <h1 className="mt-1 text-2xl font-bold text-neutral-900 dark:text-neutral-50">
                {promo.name}
              </h1>
            </div>
            <a
              href={promo.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
            >
              View on source
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path d="M7 17 17 7" />
                <path d="M7 7h10v10" />
              </svg>
            </a>
          </header>

          <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs uppercase tracking-wide text-neutral-500">Active</dt>
              <dd className="mt-0.5 text-neutral-900 dark:text-neutral-100">
                {formatDateRange(promo.startsAt, promo.endsAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-neutral-500">Ends</dt>
              <dd className="mt-0.5 text-neutral-900 dark:text-neutral-100">
                {formatEndsAt(promo.endsAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-neutral-500">Scraped</dt>
              <dd className="mt-0.5 text-neutral-900 dark:text-neutral-100">
                {new Date(promo.scrapedAt).toLocaleString()}
              </dd>
            </div>
          </dl>

          {promo.description && (
            <section>
              <h2 className="mb-1 text-xs uppercase tracking-wide text-neutral-500">
                Description
              </h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                {promo.description}
              </p>
            </section>
          )}

          <section className="mt-2 rounded-lg border border-black/5 bg-neutral-50 p-4 dark:border-white/5 dark:bg-neutral-950/40">
            <h2 className="mb-2 text-xs uppercase tracking-wide text-neutral-500">
              Brand
            </h2>
            <BrandHeader brand={promo.brand} />
          </section>
        </div>
      </article>
    </main>
  );
}
