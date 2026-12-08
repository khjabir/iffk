import type { Schedule } from "./types";

/** Public reviews for a film open this long after its first screening starts (people need to have seen it). */
const AFTER_START_MS = 60 * 60 * 1000;

/**
 * When public reviews open for a film: an hour after its first listed screening starts, or, for films
 * without a listed screening (or before the schedule is published), when the festival opens.
 * Shared by the app (to explain why posting is closed) and the server (which enforces it).
 */
export function reviewsOpenAt(slug: string, schedule: Schedule): Date | null {
  if (schedule.published) {
    const starts = schedule.screenings.filter((s) => s.slug === slug).map((s) => Date.parse(s.start)).filter((t) => !Number.isNaN(t));
    if (starts.length) return new Date(Math.min(...starts) + AFTER_START_MS);
  }
  const fest = schedule.festival?.start ? Date.parse(schedule.festival.start) : NaN;
  return Number.isNaN(fest) ? null : new Date(fest);
}

export const fmtOpen = (d: Date) =>
  d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
