"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { postScrape, getScrapeJob } from "@/lib/api";
import type { ScrapeJob } from "@app/shared";

/**
 * Triggers POST /scrape, then polls the job status. On success, refreshes
 * the server component tree so the new data appears.
 *
 * Async flow matches the API contract: 202 + jobId back, then poll every
 * 3s until the job lands in succeeded/failed. The 5s NFR3 budget on
 * normal API calls is preserved because the long-running scrape never
 * blocks an HTTP request.
 *
 * UX: a 3-min wait without live progress feels broken, so we show the
 * elapsed seconds and an ETA against the expected duration.
 */
const EXPECTED_DURATION_S = 180; // matches what we measured end-to-end

export function ScrapeButton() {
  const router = useRouter();
  const [job, setJob] = useState<ScrapeJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsedS, setElapsedS] = useState(0);

  const inProgress = job?.status === "queued" || job?.status === "running";

  // Tick once a second while a scrape is in flight, so the user sees the
  // counter move even between 3s status polls.
  useEffect(() => {
    if (!inProgress || !job?.startedAt) return;
    const startMs = new Date(job.startedAt).getTime();
    const id = setInterval(() => {
      setElapsedS(Math.max(0, Math.round((Date.now() - startMs) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [inProgress, job?.startedAt]);

  async function trigger() {
    setError(null);
    setElapsedS(0);
    try {
      const initial = await postScrape();
      setJob(initial);
      void poll(initial.jobId);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // 409 = another scrape already running. Surface clearly; the user can
      // refresh the page to pick up its result when it finishes.
      if (msg.includes("409")) {
        setError("A scrape is already running. Refresh shortly.");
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

  const etaS = Math.max(0, EXPECTED_DURATION_S - elapsedS);
  let label = "Trigger scrape";
  if (job?.status === "queued") label = "Queued…";
  else if (job?.status === "running") label = `Scraping… ${elapsedS}s`;
  else if (job?.status === "succeeded") label = "Scraped ✓";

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

      {inProgress && (
        <div className="text-[10px] text-neutral-500">
          {etaS > 0 ? `~${etaS}s remaining` : "wrapping up…"} · be polite, stay paced
        </div>
      )}

      {job?.status === "succeeded" && job.stats && (
        <div className="text-[10px] text-neutral-500">
          {job.stats.promotionsScraped} promos · {job.stats.brandsScraped} brands · {Math.round(job.stats.durationMs / 1000)}s
        </div>
      )}

      {error && <div className="text-[10px] text-red-600">{error}</div>}
    </div>
  );
}
