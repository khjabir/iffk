import { BY_SLUG, SCHEDULE } from "./data";
import type { Screening, Venue } from "./types";

/** Helpers shared by the schedule page and film pages. All times are shown in IST. */

export const sid = (s: Screening) => s.id ?? `${s.slug}@${s.start}@${s.venue}`;

/**
 * The festival day a screening belongs to. Late shows (up to 5 AM) belong to the day before, as in IFFK's own
 * schedule: a 2:00 AM show "(13 Dec)" is part of the 12 December programme.
 */
export const festDay = (iso: string) => new Date(Date.parse(iso) - 5 * 3600_000 + 5.5 * 3600_000).toISOString().slice(0, 10);
export const isAfterMidnight = (iso: string) => festDay(iso) !== iso.slice(0, 10);

export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).replace("am", "AM").replace("pm", "PM");
export const dayLabel = (d: string) => new Date(d + "T12:00:00+05:30").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
export const dayLong = (d: string) => new Date(d + "T12:00:00+05:30").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
/** "13 Dec": the calendar date, shown next to late shows the way IFFK's schedule does. */
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
export const endOf = (s: Screening) => s.end ? Date.parse(s.end) : Date.parse(s.start) + ((BY_SLUG[s.slug]?.rt ?? 120) + 15) * 60000;

export const SCREENINGS: Screening[] = [...SCHEDULE.screenings].sort((a, b) => a.start.localeCompare(b.start));
export const BY_ID: Record<string, Screening> = Object.fromEntries(SCREENINGS.map((s) => [sid(s), s]));
export const screeningsOf = (slug: string) => SCREENINGS.filter((s) => s.slug === slug);
export const VENUES: Record<string, Venue> = Object.fromEntries((SCHEDULE.venues ?? []).map((v) => [v.name, v]));

/** Screenings you picked that overlap this one (with 15 minutes to get between venues). */
export function clashesWith(s: Screening, chosen: Screening[]) {
  const a = Date.parse(s.start), b = endOf(s);
  return chosen.filter((c) => sid(c) !== sid(s) && Date.parse(c.start) < b && endOf(c) > a);
}

/** Today's festival day in IST, if the festival is on. */
export function todayFestDay() {
  const d = festDay(new Date().toISOString());
  return SCREENINGS.some((s) => festDay(s.start) === d) ? d : null;
}
