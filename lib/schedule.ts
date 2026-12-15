import { BY_SLUG, SCHEDULE } from "./data";
import type { Screening, ScheduleChange, Venue } from "./types";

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
/** Screenings IFFK moved after publishing the schedule, by screening id. */
export const CHANGES: Record<string, ScheduleChange> = Object.fromEntries((SCHEDULE.changes ?? []).filter((c) => !c.cancelled && !c.added && BY_ID[c.id]).map((c) => [c.id, c]));
/** Screenings IFFK cancelled, by their old id: a plan that held one is told, and the film page says so. */
export const CANCELLED: Record<string, ScheduleChange> = Object.fromEntries((SCHEDULE.changes ?? []).filter((c) => c.cancelled && c.slug && !BY_ID[c.id]).map((c) => [c.id, c]));
export const cancelledOf = (slug: string) => Object.values(CANCELLED).filter((c) => c.slug === slug);
/** "Wed 16 Dec, 8:30 PM, Ariesplex Audi 6": where a moved screening used to be. */
export const wasLabel = (c: ScheduleChange) => `${dayLabel(festDay(c.was.start))}, ${timeLabel(c.was.start)}${isAfterMidnight(c.was.start) ? ` (${shortDate(c.was.start)})` : ""}, ${c.was.venue}`;
export const screeningsOf = (slug: string) => SCREENINGS.filter((s) => s.slug === slug);

/** Which showing of its film a screening is, and how many there are: [2, 3] = second of three (as IFFK's ●○○ markers). */
export const SEQ: Record<string, [number, number]> = (() => {
  const out: Record<string, [number, number]> = {};
  const by: Record<string, Screening[]> = {};
  for (const s of SCREENINGS) (by[s.slug] ??= []).push(s);
  for (const list of Object.values(by)) list.forEach((s, i) => { out[sid(s)] = [i + 1, list.length]; });
  return out;
})();
export const VENUES: Record<string, Venue> = Object.fromEntries((SCHEDULE.venues ?? []).map((v) => [v.name, v]));

/** Screenings you picked that overlap this one (with 15 minutes to get between venues). */
export function clashesWith(s: Screening, chosen: Screening[]) {
  const a = Date.parse(s.start), b = endOf(s);
  return chosen.filter((c) => sid(c) !== sid(s) && Date.parse(c.start) < b && endOf(c) > a);
}

/**
 * Today's festival day in IST, if the festival is on. It turns over at midnight, except while the previous
 * day's late shows (1 AM, 2 AM) are still to start or still playing: then it stays on that day until they end.
 */
export function todayFestDay(at = Date.now()) {
  const calendar = new Date(at + 5.5 * 3600_000).toISOString().slice(0, 10); // today's date in IST
  const fest = festDay(new Date(at).toISOString()); // yesterday between midnight and 5 AM
  const d = fest !== calendar && SCREENINGS.some((s) => festDay(s.start) === fest && endOf(s) > at) ? fest : calendar;
  return SCREENINGS.some((s) => festDay(s.start) === d) ? d : null;
}

/* ---------------- time windows (My plan's "free time" and "other films at this time" chips) ---------------- */
/** "14:05" in IST for a moment. */
const hhmm = (ms: number) => new Date(ms + 5.5 * 3600_000).toISOString().slice(11, 16);
/** The moment for "14:05" on a festival day: times before 5 AM belong to the night after (the late shows). */
export function festTime(day: string, t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return Date.parse(`${day}T${String(h).padStart(2, "0")}:${m[2]}:00+05:30`) + (h < 5 ? 86400_000 : 0);
}
/** A window on a festival day: `fit` = films that start and finish inside it; otherwise films that start inside it. */
export type TimeWindow = { from: number; to: number; fit: boolean };
export const windowHref = (day: string, w: TimeWindow) => `/schedule/?day=${day}&from=${hhmm(w.from)}&to=${hhmm(w.to)}${w.fit ? "&fit=1" : ""}`;
export const inWindow = (s: Screening, w: TimeWindow) => {
  const st = Date.parse(s.start);
  return w.fit ? st >= w.from && endOf(s) <= w.to : st >= w.from && st <= w.to;
};
/** Screenings of a festival day inside a window (optionally leaving some films out). */
export const screeningsIn = (day: string, w: TimeWindow, skip: Set<string> = new Set()) =>
  SCREENINGS.filter((s) => festDay(s.start) === day && !skip.has(s.slug) && inWindow(s, w));
/** "Other films around this one": anything starting up to 45 minutes either side. */
export const AROUND_MS = 45 * 60_000;
