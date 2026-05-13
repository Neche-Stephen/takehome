"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/**
 * Filter bar. Source of truth is the URL — every control writes to query
 * params, the server component re-fetches on the next render. This makes
 * filter state shareable + back-button-friendly with zero client-side store.
 */
export function Filters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();

  const [search, setSearch] = useState(params.get("search") ?? "");

  // Debounce search input -> URL so we don't refetch on every keystroke.
  useEffect(() => {
    const handle = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (search) next.set("search", search);
      else next.delete("search");
      next.delete("page"); // reset to page 1 when search changes
      if ((next.get("search") ?? "") !== (params.get("search") ?? "")) {
        startTransition(() => {
          router.replace(`${pathname}?${next.toString()}`);
        });
      }
    }, 250);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value && value.length > 0) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    startTransition(() => {
      router.replace(`${pathname}?${next.toString()}`);
    });
  }

  const view = params.get("view") ?? "list";
  const startDate = params.get("startDate") ?? "";
  const endDate = params.get("endDate") ?? "";

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-black/10 bg-white p-3 dark:border-white/10 dark:bg-neutral-900">
      <label className="flex flex-col text-xs font-medium text-neutral-700 dark:text-neutral-300">
        Search
        <input
          type="search"
          placeholder="Promo name or brand…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="mt-1 w-56 rounded-md border border-black/10 bg-white px-2 py-1 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-50"
        />
      </label>

      <label className="flex flex-col text-xs font-medium text-neutral-700 dark:text-neutral-300">
        Active from
        <input
          type="date"
          value={startDate.slice(0, 10)}
          onChange={(e) =>
            setParam(
              "startDate",
              e.target.value ? new Date(e.target.value).toISOString() : null,
            )
          }
          className="mt-1 rounded-md border border-black/10 bg-white px-2 py-1 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-50"
        />
      </label>

      <label className="flex flex-col text-xs font-medium text-neutral-700 dark:text-neutral-300">
        Active to
        <input
          type="date"
          value={endDate.slice(0, 10)}
          onChange={(e) =>
            setParam(
              "endDate",
              e.target.value ? new Date(e.target.value).toISOString() : null,
            )
          }
          className="mt-1 rounded-md border border-black/10 bg-white px-2 py-1 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-50"
        />
      </label>

      <div className="ml-auto flex items-end gap-2">
        <button
          type="button"
          onClick={() => {
            const next = new URLSearchParams(params);
            next.delete("search");
            next.delete("startDate");
            next.delete("endDate");
            next.delete("page");
            setSearch("");
            startTransition(() => router.replace(`${pathname}?${next.toString()}`));
          }}
          className="rounded-md border border-black/10 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
        >
          Clear
        </button>

        <div
          role="group"
          aria-label="View toggle"
          className="inline-flex overflow-hidden rounded-md border border-black/10 dark:border-white/10"
        >
          <button
            type="button"
            onClick={() => setParam("view", null)}
            className={`px-3 py-1 text-xs font-medium ${
              view === "list"
                ? "bg-neutral-900 text-white dark:bg-neutral-50 dark:text-neutral-900"
                : "bg-white text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
            }`}
          >
            List
          </button>
          <button
            type="button"
            onClick={() => setParam("view", "brand")}
            className={`px-3 py-1 text-xs font-medium ${
              view === "brand"
                ? "bg-neutral-900 text-white dark:bg-neutral-50 dark:text-neutral-900"
                : "bg-white text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
            }`}
          >
            By brand
          </button>
        </div>
      </div>
    </div>
  );
}
