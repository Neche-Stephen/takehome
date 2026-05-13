/** The single mall portal we scrape in this MVP. Hard-coded by design — see DESIGN.md §1. */
export const SOURCE_PORTAL = "thepromenadeshopsatbriargate.com";

export const SOURCE_BASE_URL = `https://www.${SOURCE_PORTAL}`;

/** Identifies the scraper to the source so they can complain at us if needed. NFR2. */
export const SCRAPER_USER_AGENT =
  "PromenadeScraper/0.1 (+takehome; reachable via repo owner)";
