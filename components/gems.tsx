"use client";
import { useEffect, useState } from "react";
import { FILMS, isScheduled } from "@/lib/data";
import { endOf, screeningsOf } from "@/lib/schedule";
import { usePulse } from "@/lib/pulse";
import { useStore } from "@/lib/store";
import type { IndexFilm } from "@/lib/types";
import { Shelf } from "./ui";

export type Gem = { f: IndexFilm; shortlisted: number; quality: number };

/** How a gem's quality is judged: the online audience score (IMDb, Letterboxd, MUBI, out of 10), lifted a little by awards and big festivals. */
const quality = (f: IndexFilm) => (f.sc ?? 0) + 0.1 * Math.min(f.win, 4) + 0.1 * Math.min(f.circ.length, 3);
const goodEnough = (f: IndexFilm) => f.sc != null && (f.sc >= 7.2 || (f.sc >= 6.8 && f.win > 0));

/**
 * Hidden gems: well-rated films (by online audiences and critics' festivals) that few delegates have shortlisted,
 * still to screen, and not already on your own list. "Few" = in the least-shortlisted 40% of films still to screen
 * (at least 2, so it works early in the festival). Worked out on the phone from data it already has.
 */
export function useGems(): Gem[] | null | undefined {
  const pulse = usePulse();
  const list = useStore((s) => s.list);
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), []);
  if (pulse === undefined || !now) return undefined;
  if (pulse === null) return null;
  const upcoming = FILMS.filter((f) => isScheduled(f.s) && screeningsOf(f.s).some((s) => endOf(s) > now));
  const counts = upcoming.map((f) => pulse.by.get(f.s)?.shortlisted ?? 0).sort((a, b) => a - b);
  const few = Math.max(2, counts[Math.floor(counts.length * 0.4)] ?? 0);
  return upcoming
    .filter((f) => goodEnough(f) && !list[f.s])
    .map((f) => ({ f, shortlisted: pulse.by.get(f.s)?.shortlisted ?? 0, quality: quality(f) }))
    .filter((g) => g.shortlisted <= few)
    .sort((a, b) => b.quality - a.quality || a.shortlisted - b.shortlisted)
    .slice(0, 40);
}

/** Short, for shelf tiles. */
const gemTile = (g: Gem) => `★ ${g.f.sc!.toFixed(1)}/10 · ${g.shortlisted ? `${g.shortlisted} ${g.shortlisted === 1 ? "list" : "lists"}` : "on no lists"}`;
export const gemLine = (g: Gem) => `★ ${g.f.sc!.toFixed(1)}/10  ·  ${g.shortlisted ? `only ${g.shortlisted} shortlisted` : "not shortlisted yet"}`;

/** Home page shelf. */
export function GemsShelf() {
  const gems = useGems();
  if (!gems || gems.length < 4) return null;
  const line = new Map(gems.map((g) => [g.f.s, gemTile(g)]));
  return <Shelf title="Hidden gems" sub="Rated highly by audiences and critics, but few delegates have shortlisted them. Still to screen."
    href="/gems/" films={gems.slice(0, 20).map((g) => g.f)} total={gems.length} tileSub={(f) => line.get(f.s) ?? ""} />;
}
