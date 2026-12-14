"use client";
import { useEffect, useState } from "react";
import { BY_SLUG } from "./data";
import { backendEnabled } from "./track";
import type { IndexFilm } from "./types";

export type TopFilm = { f: IndexFilm; n: number; avg: number; verified: number };
export type Top = { films: TopFilm[]; minReviews: number; minFilms: number };

let cache: Promise<Top | null> | null = null;

/** IFFK audience favourites (films with enough public reviews), fetched once per app start. */
function load(): Promise<Top | null> {
  cache ??= backendEnabled().then(async (on) => {
    if (!on) return null;
    const d = await (await fetch("/api/top/")).json();
    if (!d.enabled) return null;
    return { minReviews: d.minReviews, minFilms: d.minFilms, films: (d.films as { slug: string; n: number; avg: number; verified?: number }[]).filter((x) => BY_SLUG[x.slug]).map((x) => ({ f: BY_SLUG[x.slug], n: x.n, avg: x.avg, verified: x.verified ?? 0 })) };
  }).catch(() => { cache = null; return null; });
  return cache;
}

export function useAudienceTop() {
  const [top, setTop] = useState<Top | null | undefined>(undefined);
  useEffect(() => { load().then(setTop); }, []);
  return top;
}

export const audienceSub = (t: TopFilm) => `★ ${t.avg.toFixed(1)}/5 from ${t.n} ratings`;
