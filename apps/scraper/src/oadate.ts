/**
 * The mall portal exposes promo start/end dates as OLE Automation Dates
 * (e.g., `data-start="46154.53840"`). That's days-since-1899-12-30 with the
 * fractional part being time-of-day.
 *
 * Why this encoding: probably leaks from a ColdFusion / Excel-influenced
 * back end. We convert at the scraper boundary so nothing downstream has
 * to know about it.
 */
const OADATE_EPOCH_MS = Date.UTC(1899, 11, 30); // 1899-12-30 UTC
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function oadateToDate(raw: string | number | null | undefined): Date | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return null;
  const ms = OADATE_EPOCH_MS + n * MS_PER_DAY;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d;
}
