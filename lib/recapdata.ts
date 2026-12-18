"use client";
import { useMemo } from "react";
import { BY_SLUG } from "./data";
import { pickLine } from "./pickline";
import { BY_ID, SCREENINGS, festDay, isAfterMidnight, todayFestDay } from "./schedule";
import { plannedShow, useStore } from "./store";
import type { IndexFilm, Screening } from "./types";

/**
 * What "Share your IFFK" is made from, worked out from your own list: kept apart from the drawing code
 * (components/recap.tsx), so Home can show its numbers without loading the picture maker.
 */

/** s = the IFFK screening you saw it at, when known (you said, or it was the one in your plan) */
export type Seen = { f: IndexFilm; stars: number; note: string; added: number; s?: Screening };
/** Where and when you watched, from the films whose screening is known. */
export type Where = {
  located: number; days: number; theatres: number;
  /** the most visited theatre(s), with the films seen at each; more than one when they tie */
  topVenue: { v: string[]; n: number } | null;
  /** the most films seen in one day, and on which day(s); more than one when they tie */
  busiest: { days: string[]; n: number } | null;
  earliest: Screening | null; latest: Screening | null; late: number;
  /** how many of your shows started at that same earliest / latest time (on different days, say) */
  earliestN: number; latestN: number;
};
export type Recap = {
  films: IndexFilm[]; minutes: number; countries: number; languages: number;
  top: { f: IndexFilm; stars: number; line: string } | null; avg: number | null; rated: number;
  /** your highest and lowest ratings, and how many films got each */
  hi: { v: number; n: number } | null; lo: { v: number; n: number } | null;
  where: Where | null; longest: IndexFilm | null;
};

/** The festival's size, for "6 of 8 days" and "9 of 21 theatres". */
export const FEST_DAYS = new Set(SCREENINGS.map((s) => festDay(s.start))).size;
export const FEST_THEATRES = new Set(SCREENINGS.map((s) => s.venue)).size;

/** minutes into the festival day (which runs 5 AM to 5 AM), so a 1 AM show counts as later than 11 PM */
const clock = (iso: string) => { const d = new Date(Date.parse(iso) + 5.5 * 3600_000); return d.getUTCHours() * 60 + d.getUTCMinutes() + (isAfterMidnight(iso) ? 1440 : 0); };
/** the commonest values and how often each occurs: every one that ties for the top, not just the first found */
const most = <T,>(xs: T[]): { top: T[]; n: number } | null => {
  const n = new Map<T, number>();
  xs.forEach((x) => n.set(x, (n.get(x) ?? 0) + 1));
  const max = Math.max(0, ...n.values());
  return max ? { top: [...n].filter(([, c]) => c === max).map(([x]) => x), n: max } : null;
};

function where(seen: Seen[]): Where | null {
  const shows = seen.map((x) => x.s).filter((s): s is Screening => !!s);
  if (!shows.length) return null;
  const byClock = [...shows].sort((a, b) => clock(a.start) - clock(b.start));
  const v = most(shows.map((s) => s.venue)), d = most(shows.map((s) => festDay(s.start)));
  return {
    located: shows.length,
    days: new Set(shows.map((s) => festDay(s.start))).size,
    theatres: new Set(shows.map((s) => s.venue)).size,
    topVenue: v ? { v: v.top.sort(), n: v.n } : null,
    busiest: d && d.n > 1 ? { days: d.top.sort(), n: d.n } : null,
    earliest: byClock[0], latest: byClock[byClock.length - 1],
    late: shows.filter((s) => clock(s.start) >= 22 * 60).length,
    earliestN: shows.filter((s) => clock(s.start) === clock(byClock[0].start)).length,
    latestN: shows.filter((s) => clock(s.start) === clock(byClock[byClock.length - 1].start)).length,
  };
}
export type Data = {
  recap: Recap; rated: Seen[]; shortlist: IndexFilm[];
  /** every film seen at IFFK, best rated first, unrated last */
  seen: Seen[];
  plan: { day: string; items: { f: IndexFilm; s: Screening }[] } | null;
};

export const summarise = (seen: Seen[]): Recap => {
  const rated = seen.filter((x) => x.stars > 0);
  const t = seen[0];
  return {
    films: seen.map((x) => x.f),
    minutes: seen.reduce((n, x) => n + (x.f.rt ?? 0), 0),
    countries: new Set(seen.flatMap((x) => x.f.c)).size,
    languages: new Set(seen.flatMap((x) => x.f.l)).size,
    top: t && t.stars > 0 ? { f: t.f, stars: t.stars, line: t.note ? pickLine(t.note) : "" } : null,
    avg: rated.length ? rated.reduce((n, x) => n + x.stars, 0) / rated.length : null,
    rated: rated.length,
    hi: rated.length ? (() => { const v = Math.max(...rated.map((x) => x.stars)); return { v, n: rated.filter((x) => x.stars === v).length }; })() : null,
    lo: rated.length ? (() => { const v = Math.min(...rated.map((x) => x.stars)); return { v, n: rated.filter((x) => x.stars === v).length }; })() : null,
    where: where(seen),
    longest: seen.reduce<IndexFilm | null>((m, x) => ((x.f.rt ?? 0) > (m?.rt ?? 0) ? x.f : m), null),
  };
};

export function useData(): Data {
  const list = useStore((s) => s.list);
  const reviews = useStore((s) => s.me?.reviews);
  return useMemo(() => {
    // only films seen at the festival: one you said you saw outside IFFK stays out of your IFFK posts and numbers
    const seen: Seen[] = Object.entries(list).filter(([slug, e]) => e.pick === "seen" && !e.elsewhere && BY_SLUG[slug])
      .map(([slug, e]) => {
        const id = e.watched && e.watched !== "-" ? e.watched : !e.watched ? plannedShow(e) : undefined;
        return { f: BY_SLUG[slug], stars: e.stars ?? 0, note: (reviews?.[slug]?.body ?? e.note ?? "").trim(), added: e.added ?? 0, s: id ? BY_ID[id] : undefined };
      })
      .sort((a, b) => b.stars - a.stars || Number(!!b.note) - Number(!!a.note) || (b.f.sc ?? 0) - (a.f.sc ?? 0) || a.added - b.added);
    const shortlist = Object.entries(list).filter(([slug, e]) => (e.pick === "must" || e.pick === "maybe") && BY_SLUG[slug])
      .sort((a, b) => Number(b[1].pick === "must") - Number(a[1].pick === "must") || (a[1].added ?? 0) - (b[1].added ?? 0)).map(([slug]) => BY_SLUG[slug]);
    // the plan for today if anything is left today, else the next day with something planned
    const now = Date.now(), today = todayFestDay(now);
    const going = Object.entries(list).filter(([slug, e]) => e.screening && e.pick !== "skip" && BY_ID[e.screening] && BY_SLUG[slug])
      .map(([slug, e]) => ({ f: BY_SLUG[slug], s: BY_ID[e.screening!] })).sort((a, b) => a.s.start.localeCompare(b.s.start));
    const upcoming = going.filter((x) => Date.parse(x.s.start) + (x.f.rt ?? 120) * 60000 > now);
    const day = upcoming.length ? (today && upcoming.some((x) => festDay(x.s.start) === today) ? today : festDay(upcoming[0].s.start)) : null;
    return {
      recap: summarise(seen), rated: seen.filter((x) => x.stars > 0), shortlist, seen,
      plan: day ? { day, items: going.filter((x) => festDay(x.s.start) === day) } : null,
    };
  }, [list, reviews]);
}

/** Your festival so far (Home's card uses the numbers). */
export function useRecap(): Recap { return useData().recap; }

export const hoursLabel = (min: number) => (min >= 60 ? `${Math.round(min / 60)}h` : `${min}m`);

