"use client";
import { useSyncExternalStore } from "react";
import { getState } from "./store";
import { backendEnabled, deviceId } from "./track";

/**
 * Likes on your own reviews, for the heart next to the profile icon.
 *
 * Kept on the phone so the heart and its count show instantly on every open; refreshed quietly in the background
 * at most every 5 minutes, and only for people who have posted reviews (everyone else never asks the server).
 * "New" means likes that arrived since you last opened the Likes page.
 */
export type MyLike = { id: string; slug: string; likes: number; last: number };
type Saved = { at: number; r: [string, string, number, number][]; seen?: Record<string, number> };

const KEY = "iffk26.inbox";
const FRESH_MS = 5 * 60e3;
const SOON_MS = 30e3; // opening the Likes page asks again if the last answer is older than this

let saved: Saved | null = null;
let snap: { list: MyLike[]; total: number; fresh: number; seen: Record<string, number>; at: number } | null = null;
const subs = new Set<() => void>();
let inflight: Promise<void> | null = null;

function read(): Saved {
  if (saved) return saved;
  try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
  return (saved ??= { at: 0, r: [] });
}
function write(s: Saved) {
  saved = s; snap = null;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
  subs.forEach((f) => f());
}
const EMPTY = { list: [] as MyLike[], total: 0, fresh: 0, seen: {} as Record<string, number>, at: 0 };
function compute() {
  if (snap) return snap;
  const s = read();
  const seen = s.seen ?? {};
  const list = s.r.map(([id, slug, likes, last]) => ({ id, slug, likes, last }));
  const total = list.reduce((a, x) => a + x.likes, 0);
  const fresh = list.reduce((a, x) => a + Math.max(0, x.likes - (seen[x.id] ?? 0)), 0);
  return (snap = { list, total, fresh, seen, at: s.at });
}

const hasReviews = () => Object.values(getState().me?.reviews ?? {}).some((r) => r.id);

/** Ask the server for your like counts, unless the saved answer is recent enough. Never more than one request at a time. */
export function refreshLikes(maxAge = FRESH_MS): Promise<void> {
  if (typeof window === "undefined" || !hasReviews()) return Promise.resolve();
  if (Date.now() - read().at < maxAge) return Promise.resolve();
  inflight ??= (async () => {
    if (!(await backendEnabled())) return;
    const r = await fetch(`/api/likes/?d=${encodeURIComponent(deviceId())}`);
    if (!r.ok) return;
    const d = await r.json();
    if (!Array.isArray(d.reviews)) return;
    write({ ...read(), at: Date.now(), r: d.reviews });
  })().catch(() => {}).finally(() => { inflight = null; });
  return inflight;
}

/** You've looked at your likes: the count on the heart goes back to zero. */
export function markLikesSeen() {
  const s = read();
  write({ ...s, seen: Object.fromEntries(s.r.map(([id, , n]) => [id, n])) });
}

/** Like counts as of your last visit to the Likes page. */
export const likesSeen = () => ({ ...(read().seen ?? {}) });

/** After signing in or out the reviews are someone else's: forget the saved counts (what you've seen is kept). */
export function resetLikes() { write({ ...read(), at: 0, r: [] }); }

export function useMyLikes() {
  return useSyncExternalStore(
    (f) => { subs.add(f); return () => subs.delete(f); },
    compute,
    () => EMPTY,
  );
}

export const LIKES_FRESH_SOON = SOON_MS;
