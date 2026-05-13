import { Router, type Request, type Response } from "express";
import { getJob, isScrapeInProgress, startScrape } from "../scrape-jobs.js";

export const scrapeRouter: Router = Router();

/** Start a scrape. Returns 202 immediately; client polls /scrape/jobs/:id. */
scrapeRouter.post("/", (_req: Request, res: Response) => {
  const existing = isScrapeInProgress();
  if (existing) {
    res.status(409).json({
      error: "scrape_in_progress",
      jobId: existing,
      message: "another scrape is currently running; one at a time",
    });
    return;
  }
  const job = startScrape();
  res.status(202).json(job);
});

scrapeRouter.get("/jobs/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  if (!id) {
    res.status(400).json({ error: "missing_id" });
    return;
  }
  const job = getJob(id);
  if (!job) {
    res.status(404).json({ error: "not_found", message: `no job with id ${id}` });
    return;
  }
  res.json(job);
});
