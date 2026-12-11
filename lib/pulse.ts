"use client";
import { useEffect, useState } from "react";
import { BY_SLUG } from "./data";
import { backendEnabled } from "./track";
import type { IndexFilm } from "./types";

/** One film's delegate numbers (see app/api/pulse). */
export type Pulse = { f: IndexFilm; shortlisted: number; today: number; ratings: number; rating: number | null };
export type PulseData = { at: string; by: Map<string, Pulse>; films: Pulse[] };

/** A delegate rating is shown once this many people rated the film. */
export const MIN_RATINGS = 3;
/** The trending shelf appears once this many films have been shortlisted by at least 2 people. */
export const MIN_TRENDING = 5;
/** The trending ranking shows at most this many films. */
export const MAX_TRENDING = 50;

const KEY = "iffk26.pulse";
const FRESH_MS = 5 * 60e3; // the server refreshes every 5 minutes, so there's no point asking more often
let cache: Promise<PulseData | null> | null = null;

function shape(raw: { at: string; films: [string, number, number, number, number | null][] }): PulseData {
  const films = raw.films.filter(([s]) => BY_SLUG[s]).map(([s, shortlisted, today, ratings, rating]) => ({ f: BY_SLUG[s], shortlisted, today, ratings, rating }));
  return { at: raw.at, films, by: new Map(films.map((p) => [p.f.s, p])) };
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

export function usePulse() {
  const [p, setP] = useState<PulseData | null | undefined>(undefined);
  useEffect(() => { let on = true; load().then((x) => on && setP(x)); return () => { on = false; }; }, []);
  return p;
}

/** The delegate rating for a film, or null until enough people rated it. */
export const delegateRating = (p?: Pulse) => (p && p.rating != null && p.ratings >= MIN_RATINGS ? { avg: p.rating, n: p.ratings } : null);

export const fmtCount = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
