import type { HoursInterval } from "@app/shared";

export function formatDateRange(startsAt: string | null, endsAt: string | null): string {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  if (startsAt && endsAt) return `${fmt(startsAt)} – ${fmt(endsAt)}`;
  if (endsAt) return `Ends ${fmt(endsAt)}`;
  if (startsAt) return `From ${fmt(startsAt)}`;
  return "Ongoing";
}

export function formatEndsAt(endsAt: string | null): string {
  if (!endsAt) return "Ongoing";
  const end = new Date(endsAt);
  const now = new Date();
  const dayMs = 24 * 60 * 60 * 1000;
  const daysOut = Math.round((end.getTime() - now.getTime()) / dayMs);

  if (daysOut < 0) return "Ended";
  if (daysOut === 0) return "Ends today";
  if (daysOut === 1) return "Ends tomorrow";
  if (daysOut <= 7) return `Ends in ${daysOut}d`;
  return `Ends ${end.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

export function formatHours(hours: HoursInterval[]): string {
  if (hours.length === 0) return "Hours unavailable";
  return hours
    .map((h) => {
      const range =
        h.opens && h.closes ? `${h.opens} – ${h.closes}` : "—";
      return `${h.label}: ${range}`;
    })
    .join(" · ");
}
