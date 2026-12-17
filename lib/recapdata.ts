"use client";
import { useMemo } from "react";
import { BY_SLUG } from "./data";
import { pickLine } from "./pickline";
import { BY_ID, festDay, todayFestDay } from "./schedule";
import { useStore } from "./store";
import type { IndexFilm, Screening } from "./types";

/**
 * What "Share your IFFK" is made from, worked out from your own list: kept apart from the drawing code
 * (components/recap.tsx), so Home can show its numbers without loading the picture maker.
 */

export type Seen = { f: IndexFilm; stars: number; note: string; added: number };
export type Recap = {
  films: IndexFilm[]; minutes: number; countries: number; languages: number;
  top: { f: IndexFilm; stars: number; line: string } | null; avg: number | null;
};
export type Data = {
  recap: Recap; rated: Seen[]; shortlist: IndexFilm[];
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
  };
};

export function useData(): Data {
  const list = useStore((s) => s.list);
  const reviews = useStore((s) => s.me?.reviews);
  return useMemo(() => {
    // only films seen at the festival: one you said you saw outside IFFK stays out of your IFFK posts and numbers
    const seen: Seen[] = Object.entries(list).filter(([slug, e]) => e.pick === "seen" && !e.elsewhere && BY_SLUG[slug])
      .map(([slug, e]) => ({ f: BY_SLUG[slug], stars: e.stars ?? 0, note: (reviews?.[slug]?.body ?? e.note ?? "").trim(), added: e.added ?? 0 }))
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
      recap: summarise(seen), rated: seen.filter((x) => x.stars > 0), shortlist,
      plan: day ? { day, items: going.filter((x) => festDay(x.s.start) === day) } : null,
    };
  }, [list, reviews]);
}

/** Your festival so far (Home's card uses the numbers). */
export function useRecap(): Recap { return useData().recap; }

export const hoursLabel = (min: number) => (min >= 60 ? `${Math.round(min / 60)}h` : `${min}m`);

