"use client";
import { isScheduled } from "@/lib/data";
import { delegateRating, fmtCount, MAX_TRENDING, MIN_TRENDING, usePulse, type Pulse } from "@/lib/pulse";
import { Shelf } from "./ui";

/** Most shortlisted first; ties go to the one gaining more today. */
export const byShortlist = (a: Pulse, b: Pulse) => b.shortlisted - a.shortlisted || b.today - a.today;

const tileLine = (p: Pulse) => {
  const r = delegateRating(p);
  return [`${fmtCount(p.shortlisted)} shortlisted`, r ? `★ ${r.avg.toFixed(1)}/5` : p.today ? `+${p.today} today` : ""].filter(Boolean).join("  ·  ");
};

/** Home page shelf: the films most delegates have on their lists, once a few films have real numbers. */
export function TrendingShelf() {
  const pulse = usePulse();
  if (!pulse) return null;
  const all = pulse.films.filter((p) => p.shortlisted >= 2).sort(byShortlist).slice(0, MAX_TRENDING);
  if (all.length < MIN_TRENDING) return null;
  const shown = all.filter((p) => isScheduled(p.f.s));
  const line = new Map(shown.map((p) => [p.f.s, tileLine(p)]));
  return <Shelf title="Trending among delegates" sub="The films most people have on their Must see and Maybe lists."
    href="/trending/" top10 films={shown.map((p) => p.f)} total={all.length} tileSub={(f) => line.get(f.s) ?? ""} />;
}
