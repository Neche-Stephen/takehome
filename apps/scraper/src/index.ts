/**
 * Scraper CLI. Runs the pipeline once and exits.
 *
 * Used in two ways:
 *   - `pnpm scrape` for ad-hoc / dev runs
 *   - spawned by the API as a child process when POST /scrape is called
 */
import { runScrape } from "./scrape.js";
import { log } from "./logger.js";

async function main() {
  try {
    const stats = await runScrape();
    // Emit a final machine-readable line so the API parent process can read stats off stdout.
    process.stdout.write(
      JSON.stringify({ ok: true, stats }) + "\n",
    );
    process.exit(0);
  } catch (err) {
    log.error("scrape failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }) + "\n",
    );
    process.exit(1);
  }
}

main();
