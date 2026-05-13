import { getBrands, getPromotions, ApiClientError } from "@/lib/api";
import { Filters } from "@/components/Filters";
import { PromotionCard } from "@/components/PromotionCard";
import { BrandHeader } from "@/components/BrandHeader";
import { Pagination } from "@/components/Pagination";
import { ScrapeButton } from "@/components/ScrapeButton";
import type { Promotion, BrandWithCount } from "@app/shared";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function first(v: string | string[] | undefined): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v;
}

export default async function Home({ searchParams }: PageProps) {
  const sp = await searchParams;
  const search = first(sp.search);
  const startDate = first(sp.startDate);
  const endDate = first(sp.endDate);
  const view = first(sp.view) === "brand" ? "brand" : "list";
  const page = Math.max(1, Number(first(sp.page) ?? 1) || 1);
  const pageSize = view === "brand" ? 100 : 12;

  let promosPage: Awaited<ReturnType<typeof getPromotions>> | null = null;
  let brands: BrandWithCount[] = [];
  let apiError: string | null = null;

  try {
    const [p, b] = await Promise.all([
      getPromotions({ search, startDate, endDate, page, pageSize }),
      view === "brand" ? getBrands() : Promise.resolve([] as BrandWithCount[]),
    ]);
    promosPage = p;
    brands = b;
  } catch (e) {
    apiError =
      e instanceof ApiClientError
        ? `API ${e.status}: ${e.message}`
        : e instanceof Error
          ? e.message
          : "Unknown API error";
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
            Promotions
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            The Promenade Shops at Briargate ·{" "}
            {promosPage ? `${promosPage.total} total` : "loading…"}
          </p>
        </div>
        <ScrapeButton />
      </header>

      <Filters />

      <div className="mt-4">
        {apiError && <ApiErrorBanner message={apiError} />}

        {!apiError && promosPage && promosPage.items.length === 0 && (
          <EmptyState
            isFiltered={Boolean(search ?? startDate ?? endDate)}
            total={promosPage.total}
          />
        )}

        {!apiError && promosPage && promosPage.items.length > 0 && (
          view === "brand" ? (
            <GroupedByBrand promotions={promosPage.items} brands={brands} />
          ) : (
            <>
              <ListView promotions={promosPage.items} />
              <Pagination page={promosPage.page} totalPages={promosPage.totalPages} />
            </>
          )
        )}
      </div>
    </main>
  );
}

function ListView({ promotions }: { promotions: Promotion[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {promotions.map((p) => (
        <PromotionCard key={p.id} promotion={p} />
      ))}
    </div>
  );
}

function GroupedByBrand({
  promotions,
  brands,
}: {
  promotions: Promotion[];
  brands: BrandWithCount[];
}) {
  const countById = new Map(brands.map((b) => [b.id, b.promotionCount]));
  // Bucket filtered promotions by brand id (filters apply to the grouped view too).
  const groups = new Map<string, { brand: Promotion["brand"]; items: Promotion[] }>();
  for (const p of promotions) {
    const bucket = groups.get(p.brand.id) ?? { brand: p.brand, items: [] };
    bucket.items.push(p);
    groups.set(p.brand.id, bucket);
  }
  const ordered = Array.from(groups.values()).sort((a, b) =>
    a.brand.name.localeCompare(b.brand.name),
  );

  return (
    <div className="flex flex-col gap-8">
      {ordered.map(({ brand, items }) => (
        <section key={brand.id} className="flex flex-col gap-3">
          <BrandHeader
            brand={brand}
            promotionCount={countById.get(brand.id) ?? items.length}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((p) => (
              <PromotionCard key={p.id} promotion={p} hideBrand />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function EmptyState({
  isFiltered,
  total,
}: {
  isFiltered: boolean;
  total: number;
}) {
  // Three cases:
  //  1. DB is empty (total === 0 && no filter): the first-run experience on a
  //     fresh clone. Loud amber callout pointing at Trigger scrape.
  //  2. Filters matched nothing (total === 0 && filter set): generic, says
  //     "broaden filters".
  //  3. Paged past the end (total > 0 && items.length === 0): we still get
  //     here; show generic empty-state. Rare edge.
  const dbEmpty = total === 0 && !isFiltered;

  if (dbEmpty) {
    return (
      <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-8 text-center dark:border-amber-900 dark:bg-amber-950/40">
        <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
          The database is empty — no promotions have been scraped yet.
        </p>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-amber-800 dark:text-amber-300">
          Click <strong>Trigger scrape</strong> in the top-right to fetch live
          data from{" "}
          <code className="rounded bg-amber-100 px-1 dark:bg-amber-900/50">
            thepromenadeshopsatbriargate.com
          </code>
          . The scrape walks ~70 pages with a polite 1.5 s delay between
          requests (see <code>DESIGN.md</code>), so this takes about 3 minutes
          the first time. The button shows live progress while it runs and
          this page will refresh on its own when the data lands.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-dashed border-black/10 bg-white p-8 text-center dark:border-white/10 dark:bg-neutral-900">
      <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
        {isFiltered ? "No promotions match these filters." : "No promotions on this page."}
      </p>
      <p className="mt-1 text-xs text-neutral-500">
        {isFiltered
          ? "Clear the search or date range to broaden the results."
          : "Try going back to page 1."}
      </p>
    </div>
  );
}

function ApiErrorBanner({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
      <div className="font-semibold">Couldn&apos;t reach the API</div>
      <div className="mt-1 text-xs">{message}</div>
      <div className="mt-2 text-xs text-red-600 dark:text-red-300">
        Is the API running at{" "}
        <code>{process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}</code>?
        Try <code>pnpm dev:api</code>.
      </div>
    </div>
  );
}
