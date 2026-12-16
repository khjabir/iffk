"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BY_SLUG } from "./data";
import { backendEnabled } from "./track";
import type { IndexFilm } from "./types";

/** One film's delegate numbers (see app/api/pulse). */
export type Pulse = { f: IndexFilm; shortlisted: number; today: number; ratings: number; rating: number | null };
export type PulseData = { at: string; by: Map<string, Pulse>; films: Pulse[]; /** hashed phones with an unread reply to their feedback */ rp: string[] };

/** A delegate rating is shown once this many people rated the film. */
export const MIN_RATINGS = 3;
/** The trending shelf appears once this many films have been shortlisted by at least 2 people. */
export const MIN_TRENDING = 5;
/** The trending ranking shows at most this many films. */
export const MAX_TRENDING = 50;

const KEY = "iffk26.pulse";
const FRESH_MS = 5 * 60e3; // the server refreshes every 5 minutes, so there's no point asking more often
let cache: Promise<PulseData | null> | null = null;

function shape(raw: { at: string; films: [string, number, number, number, number | null][]; rp?: string[] }): PulseData {
  const films = raw.films.filter(([s]) => BY_SLUG[s]).map(([s, shortlisted, today, ratings, rating]) => ({ f: BY_SLUG[s], shortlisted, today, ratings, rating }));
  return { at: raw.at, films, by: new Map(films.map((p) => [p.f.s, p])), rp: Array.isArray(raw.rp) ? raw.rp : [] };
}

/** Delegate numbers, fetched once per app start and kept on the phone for 5 minutes across reloads. */
function load(): Promise<PulseData | null> {
  cache ??= (async () => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (saved && Date.now() - saved.got < FRESH_MS) return shape(saved);
    } catch {}
    if (!(await backendEnabled())) return null;
    const d = await (await fetch("/api/pulse/")).json();
    if (!d.enabled) return null;
    try { sessionStorage.setItem(KEY, JSON.stringify({ ...d, got: Date.now() })); } catch {}
    return shape(d);
  })().catch(() => { cache = null; return null; });
  return cache;
}

/** Hashed phones with an unread reply to their feedback (from the same cached pulse, so no extra request). */
export const pulseReplyHints = () => load().then((d) => d?.rp ?? []);

/**
 * One film's delegate rating for a poster tag, as a number (0 = none yet). Every poster on a page shares one
 * subscription: no state or effect per poster, and only a poster whose number changes redraws.
 */
let shared: PulseData | null = null;
const listeners = new Set<() => void>();
let asked = false;
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  if (!asked) { asked = true; load().then((d) => { shared = d; listeners.forEach((l) => l()); }); }
  return () => { listeners.delete(fn); };
};
export function usePosterRating(slug: string): number {
  return useSyncExternalStore(subscribe, () => { const r = delegateRating(shared?.by.get(slug)); return r ? Math.round(r.avg * 10) / 10 : 0; }, () => 0);
}

export function usePulse() {
  const [p, setP] = useState<PulseData | null | undefined>(undefined);
  useEffect(() => { let on = true; load().then((x) => on && setP(x)); return () => { on = false; }; }, []);
  return p;
}

/** The delegate rating for a film, or null until enough people rated it. */
export const delegateRating = (p?: Pulse) => (p && p.rating != null && p.ratings >= MIN_RATINGS ? { avg: p.rating, n: p.ratings } : null);

export const fmtCount = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

/**
 * A shelf's films with the delegates' favourites first: how many shortlisted it (against the most shortlisted
 * film on the shelf) and how well it is rated (a few ratings count for less: they lean towards an average 3.5★).
 * An unrated film counts as average, so a film nobody has seen yet isn't pushed below poorly rated ones.
 * Films with no delegate data keep the shelf's own order, after the rest; with no data at all nothing moves.
 */
export function byDelegates<T extends { s: string }>(films: T[], p: PulseData | null | undefined): T[] {
  if (!p || !films.some((f) => p.by.has(f.s))) return films;
  const PRIOR = 3.5, WEIGHT = 3;
  const most = Math.max(1, ...films.map((f) => p.by.get(f.s)?.shortlisted ?? 0));
  const score = (f: T) => {
    const x = p.by.get(f.s);
    if (!x || (!x.shortlisted && !x.ratings)) return -1;
    const rated = x.rating != null && x.ratings > 0 ? (x.rating * x.ratings + PRIOR * WEIGHT) / (x.ratings + WEIGHT) : PRIOR;
    return 0.55 * (x.shortlisted / most) + 0.45 * ((rated - 1) / 4);
  };
  return films.map((f, i) => ({ f, i, v: score(f) })).sort((a, b) => b.v - a.v || a.i - b.i).map((x) => x.f);
}
