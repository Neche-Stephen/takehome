/**
 * In-memory async scrape job tracker.
 *
 * Why not a real queue: see DESIGN.md §4. For a single-instance MVP this is
 * enough — one scrape at a time, jobs visible via GET /scrape/jobs/:id.
 *
 * Trade-off: jobs disappear on API restart. Acceptable here; replace with
 * BullMQ + Redis when multi-instance.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  ScrapeJobStatsSchema,
  type ScrapeJob,
  type ScrapeJobStats,
} from "@app/shared";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
/** apps/api/src -> repo root -> apps/scraper */
const SCRAPER_DIR = path.resolve(__dirname, "../../scraper");

const jobs = new Map<string, ScrapeJob>();
let active: string | null = null;

export function getJob(jobId: string): ScrapeJob | undefined {
  return jobs.get(jobId);
}

export function isScrapeInProgress(): string | null {
  return active;
}

const ScraperFinalLineSchema = z.union([
  z.object({ ok: z.literal(true), stats: ScrapeJobStatsSchema }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

export function startScrape(): ScrapeJob {
  if (active) {
    const existing = jobs.get(active);
    if (existing) return existing;
  }

  const jobId = randomUUID();
  const job: ScrapeJob = {
    jobId,
    status: "queued",
    startedAt: null,
    finishedAt: null,
    stats: null,
    error: null,
  };
  jobs.set(jobId, job);
  active = jobId;

  // Spawn the scraper as a child process so a crash there can't take down the API (NFR5).
  // Using pnpm so the workspace path resolution + .env loading match the CLI behavior.
  const child = spawn("pnpm", ["--filter", "@app/scraper", "start"], {
    cwd: SCRAPER_DIR,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  job.status = "running";
  job.startedAt = new Date().toISOString();

  let stdoutBuf = "";
  let stderrBuf = "";
  child.stdout.on("data", (chunk: Buffer) => {
    stdoutBuf += chunk.toString("utf8");
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderrBuf += chunk.toString("utf8");
  });

  child.on("close", (code) => {
    job.finishedAt = new Date().toISOString();
    active = null;

    // The scraper prints exactly one final JSON line: { ok, stats? | error? }.
    // We pluck the last JSON-parseable line from stdout.
    let final: { ok: boolean; stats?: ScrapeJobStats; error?: string } | null = null;
    const lines = stdoutBuf.trim().split(/\n/).reverse();
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) continue;
      try {
        const parsed = ScraperFinalLineSchema.parse(JSON.parse(trimmed));
        final = parsed.ok
          ? { ok: true, stats: parsed.stats }
          : { ok: false, error: parsed.error };
        break;
      } catch {
        /* not the final line; keep looking */
      }
    }

    if (code === 0 && final?.ok && final.stats) {
      job.status = "succeeded";
      job.stats = final.stats;
    } else {
      job.status = "failed";
      job.error =
        final && !final.ok
          ? (final.error ?? "scraper exited without stats")
          : stderrBuf.trim().slice(-500) ||
            `scraper exited with code ${code ?? "?"}`;
    }
  });

  child.on("error", (err) => {
    job.status = "failed";
    job.error = err.message;
    job.finishedAt = new Date().toISOString();
    active = null;
  });

  return job;
}
