"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";

interface Props {
  page: number;
  totalPages: number;
}

export function Pagination({ page, totalPages }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function go(p: number) {
    if (p < 1 || p > totalPages) return;
    const next = new URLSearchParams(params);
    if (p === 1) next.delete("page");
    else next.set("page", String(p));
    router.replace(`${pathname}?${next.toString()}`);
  }

  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-center gap-2 py-4 text-sm">
      <button
        type="button"
        onClick={() => go(page - 1)}
        disabled={page <= 1}
        className="rounded border border-black/10 px-3 py-1 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/10 dark:hover:bg-neutral-800"
      >
        ← Prev
      </button>
      <span className="text-neutral-600 dark:text-neutral-300">
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        onClick={() => go(page + 1)}
        disabled={page >= totalPages}
        className="rounded border border-black/10 px-3 py-1 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/10 dark:hover:bg-neutral-800"
      >
        Next →
      </button>
    </div>
  );
}
