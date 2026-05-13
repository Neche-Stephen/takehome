"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { postScrape, getScrapeJob } from "@/lib/api";
import type { ScrapeJob } from "@app/shared";

/**
 * Triggers POST /scrape, then polls the job status. On success, refreshes
 * the server component tree so the new data appears.
 *
 * Async flow matches the API contract: we get a 202 + jobId back, then poll
 * every 3s until the job lands in succeeded/failed. The 5s NFR3 budget on
 * normal API calls is preserved because the long-running scrape never
 * blocks an HTTP request.
 */
export function ScrapeButton() {
  const router = useRouter();
  const [job, setJob] = useState<ScrapeJob | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inProgress = job?.status === "queued" || job?.status === "running";

  async function trigger() {
    setError(null);
    try {
      const initial = await postScrape();
      setJob(initial);
      void poll(initial.jobId);
    } catch (e) {
      // 409 means another scrape is already running. Treat that as "join the existing one".
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("409")) {
        setError("A scrape is already running.");
      } else {
        setError(msg);
      }
    }
  }

  async function poll(jobId: string) {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    while (true) {
      await sleep(3000);
      try {
        const next = await getScrapeJob(jobId);
        setJob(next);
        if (next.status === "succeeded" || next.status === "failed") {
          if (next.status === "succeeded") router.refresh();
          else setError(next.error ?? "scrape failed");
          return;
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
  }

  let label = "Trigger scrape";
  if (job?.status === "queued") label = "Queued…";
  else if (job?.status === "running") label = "Scraping…";
  else if (job?.status === "succeeded") label = "Scraped — refresh data";

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={trigger}
        disabled={inProgress}
        className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {label}
      </button>
      {job?.stats && (
        <div className="text-[10px] text-neutral-500">
          {job.stats.promotionsScraped} promos · {job.stats.brandsScraped} brands · {Math.round(job.stats.durationMs / 1000)}s
        </div>
      )}
      {error && <div className="text-[10px] text-red-600">{error}</div>}
    </div>
  );
}
