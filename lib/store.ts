"use client";
import { useSyncExternalStore } from "react";
import { BY_SLUG, FILMS } from "./data";
import type { Taste } from "./taste";
import { analyticsOff, backendEnabled, deviceId, track } from "./track";

/**
 * Personal data (picks, ratings, notes, chosen screenings) lives only on this device in localStorage.
 *
 * Safety rules:
 * - Nothing in the programme data or the schedule ever writes here; only the person's own taps do.
 * - Each entry also remembers the film's IFFK id and title, so if a film's URL name ever changed after a
 *   data refresh, the entry is re-attached to the right film instead of being lost.
 * - Entries for films that disappear from the programme are kept, not deleted.
 * - If stored data can't be read, it is copied to a backup key before anything new is written.
 * - The previous state is kept under a second key, and the browser is asked to keep storage persistent.
 */
export type Pick = "must" | "maybe" | "seen" | "skip"; // skip = Not interested
export type Entry = { pick: Pick; added: number; stars?: number; note?: string; screening?: string; id?: string; t?: string };
export type MyReview = { id?: string; name: string; stars: number; body: string; ts: number; status?: string };
type State = { v: 1; list: Record<string, Entry>; recent: string[]; taste?: Taste; me?: { name?: string; canRename?: boolean; share?: boolean; account?: { email: string | null; name: string | null } | null; reviews?: Record<string, MyReview> } };

const KEY = "iffk26.v1";
const PREV = "iffk26.v1.prev";
const empty: State = { v: 1, list: {}, recent: [] };
let state: State = empty;
let loaded = false;
const subs = new Set<() => void>();
const starSync = new Map<string, ReturnType<typeof setTimeout>>();

/** Your public review shows your current rating: a changed rating is sent a moment later (taps are batched). */
function syncReviewStars(slug: string, stars: number) {
  clearTimeout(starSync.get(slug));
  starSync.set(slug, setTimeout(() => {
    starSync.delete(slug);
    fetch("/api/reviews/", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), slug, stars }), keepalive: true }).catch(() => {});
  }, 1500));
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const BY_ID = new Map(FILMS.map((f) => [f.id, f]));
const BY_TITLE = new Map(FILMS.map((f) => [norm(f.t), f]));

function stamp(slug: string, e: Entry): Entry {
  const f = BY_SLUG[slug];
  return f ? { ...e, id: f.id, t: f.t } : e;
}

/** Re-attach entries whose slug no longer exists; never drop anything. */
function reconcile(s: State): { state: State; changed: boolean } {
  const list: Record<string, Entry> = {};
  let changed = false;
  for (const [slug, e] of Object.entries(s.list)) {
    if (BY_SLUG[slug]) {
      const st = stamp(slug, e);
      if (st.id !== e.id || st.t !== e.t) changed = true;
      list[slug] = st;
      continue;
    }
    const match = (e.id && BY_ID.get(e.id)) || (e.t && BY_TITLE.get(norm(e.t)));
    if (match && !s.list[match.s] && !list[match.s]) {
      list[match.s] = { ...e, id: match.id, t: match.t };
      changed = true;
    } else {
      list[slug] = e; // film no longer listed: keep it so nothing is lost
    }
  }
  return { state: { ...s, v: 1, list }, changed };
}

function read(raw: string | null): State | null {
  if (!raw) return null;
  const s = JSON.parse(raw);
  if (!s || typeof s !== "object" || typeof s.list !== "object") throw new Error("unreadable");
  return { ...empty, ...s, v: 1 };
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    const s = read(raw);
    if (s) {
      const r = reconcile(s);
      state = r.state;
      localStorage.setItem(PREV, raw!); // last known good copy, refreshed once per app start
      if (r.changed) localStorage.setItem(KEY, JSON.stringify(state));
    }
  } catch {
    // keep the unreadable data somewhere safe instead of overwriting it
    try { if (raw) localStorage.setItem(`iffk26.backup.${Date.now()}`, raw); } catch {}
    try { const p = read(localStorage.getItem(PREV)); if (p) state = reconcile(p).state; } catch {}
  }
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      try { const s = read(e.newValue); if (s) state = reconcile(s).state; } catch {}
      subs.forEach((f) => f());
    }
  });
}

let askedPersist = false;
function save(next: State) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  if (!askedPersist && typeof navigator !== "undefined" && navigator.storage?.persist) {
    askedPersist = true;
    navigator.storage.persist().catch(() => {});
  }
  subs.forEach((f) => f());
}

function subscribe(f: () => void) {
  load();
  subs.add(f);
  return () => subs.delete(f);
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => { load(); return sel(state); }, () => sel(empty));
}

/** Saved films that are no longer in the programme (kept, shown on My festival). */
export const orphans = (s: State) => Object.entries(s.list).filter(([slug]) => !BY_SLUG[slug]).map(([slug, e]) => ({ slug, ...e }));

export const actions = {
  setPick(slug: string, pick: Pick | null) {
    const list = { ...state.list };
    if (pick == null) delete list[slug];
    else list[slug] = stamp(slug, { ...(list[slug] ?? { added: Date.now() }), pick });
    save({ ...state, list });
    track("pick", slug, pick ?? "none");
    if (typeof navigator !== "undefined" && "vibrate" in navigator) try { navigator.vibrate(8); } catch {}
  },
  /** 1–5 marks the film as seen with that rating; 0 clears the rating but keeps it as seen. */
  setStars(slug: string, stars: number) {
    const cur = state.list[slug] ?? { pick: "seen" as Pick, added: Date.now() };
    const next: Entry = stamp(slug, { ...cur, pick: "seen" });
    if (stars > 0) next.stars = Math.max(1, Math.min(5, Math.round(stars)));
    else delete next.stars;
    const mine = state.me?.reviews?.[slug];
    if (mine && next.stars && next.stars !== mine.stars) {
      save({ ...state, list: { ...state.list, [slug]: next }, me: { ...state.me, reviews: { ...state.me!.reviews, [slug]: { ...mine, stars: next.stars } } } });
      syncReviewStars(slug, next.stars);
    } else save({ ...state, list: { ...state.list, [slug]: next } });
    track("rate", slug, null, stars > 0 ? next.stars! : 0);
  },
  /** Saving your thoughts about a film means you've seen it. */
  setNote(slug: string, note: string) {
    const cur = state.list[slug];
    if (!cur && !note.trim()) return;
    if (!cur || cur.pick !== "seen") track("pick", slug, "seen");
    const base: Entry = cur ?? { pick: "seen", added: Date.now() };
    save({ ...state, list: { ...state.list, [slug]: stamp(slug, { ...base, pick: "seen", note }) } });
  },
  /** Choosing a screening keeps the film's existing pick; a film not yet on the list is added as Must see. */
  setScreening(slug: string, screening: string | undefined) {
    const prev = state.list[slug];
    // choosing a screening of a film marked Not interested means you changed your mind: make it Must see
    const cur = prev && prev.pick !== "skip" ? prev : { ...(prev ?? {}), pick: "must" as Pick, added: prev?.added ?? Date.now() };
    save({ ...state, list: { ...state.list, [slug]: stamp(slug, { ...cur, screening }) } });
  },
  removeOrphan(slug: string) {
    if (BY_SLUG[slug]) return;
    const list = { ...state.list };
    delete list[slug];
    save({ ...state, list });
  },
  pushRecent(q: string) {
    const t = q.trim();
    if (!t) return;
    save({ ...state, recent: [t, ...state.recent.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8) });
  },
  clearRecent() { save({ ...state, recent: [] }); },
  setTaste(taste: Taste) {
    save({ ...state, taste });
    track("taste", null, JSON.stringify(taste));
  },
  /** Your reviewer name as the server knows it (one per device; it can be changed once). */
  setReviewer(name: string | null, canRename: boolean) {
    const me = { ...state.me, canRename };
    if (name) me.name = name; else delete me.name;
    // past reviews on this device show the current name
    if (name && me.reviews) me.reviews = Object.fromEntries(Object.entries(me.reviews).map(([k, r]) => [k, { ...r, name }]));
    save({ ...state, me });
  },
  /** The Google account signed in on this phone (null when signed out). */
  setAccount(account: { email: string | null; name: string | null } | null) { save({ ...state, me: { ...state.me, account } }); },
  /** Your public reviews as the server has them: the source of truth for which reviews are yours. */
  hydrateReviews(list: { id: string; slug: string; name: string; stars: number; body: string; ts: string; status?: string }[]) {
    const reviews = Object.fromEntries(list.map((r) => [r.slug, { id: r.id, name: r.name, stars: r.stars, body: r.body, ts: Date.parse(r.ts) || Date.now(), status: r.status } as MyReview]));
    // on a new phone, reviewed films also come back as seen and rated
    const entries = { ...state.list };
    for (const r of list) {
      const cur = entries[r.slug];
      if (!cur || (cur.pick === "seen" && !cur.stars)) entries[r.slug] = stamp(r.slug, { ...(cur ?? { added: Date.now() }), pick: "seen", stars: r.stars, note: cur?.note || r.body });
    }
    save({ ...state, list: entries, me: { ...state.me, reviews } });
  },
  setShareDefault(share: boolean) { if (state.me?.share !== share) save({ ...state, me: { ...state.me, share } }); },
  saveMyReview(slug: string, r: MyReview) { save({ ...state, me: { ...state.me, name: r.name, reviews: { ...(state.me?.reviews ?? {}), [slug]: r } } }); },
  removeMyReview(slug: string) {
    const reviews = { ...(state.me?.reviews ?? {}) };
    delete reviews[slug];
    save({ ...state, me: { ...state.me, reviews } });
  },
  /**
   * One-time catch-up: lists saved on this phone before the backend existed are sent once, so festival-wide numbers
   * include them. Skipped when usage sharing is off. Runs again only if the sync format changes.
   */
  async syncToServer() {
    const FLAG = "iffk26.synced", VERSION = "1";
    load();
    try { if (localStorage.getItem(FLAG) === VERSION || analyticsOff() || !navigator.onLine) return; } catch { return; }
    if (!(await backendEnabled())) return;
    const picks = Object.entries(state.list).filter(([slug]) => BY_SLUG[slug]).map(([slug, e]) => [slug, e.pick, e.stars ?? null, e.added ?? null]);
    const taste = state.taste ? JSON.stringify(state.taste) : undefined;
    if (picks.length || taste) {
      const r = await fetch("/api/sync/", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ d: deviceId(), picks, taste }) }).catch(() => null);
      if (!r?.ok) return; // try again next time
    }
    try { localStorage.setItem(FLAG, VERSION); } catch {}
  },
  exportJson() { return JSON.stringify({ app: "iffk-2026-planner", version: 1, exported: new Date().toISOString(), list: state.list, taste: state.taste ?? null, me: state.me ?? null }, null, 2); },
  /** Merges a backup. Existing entries win unless the backup has the film and this device doesn't. */
  importJson(text: string) {
    const d = JSON.parse(text);
    if (!d || typeof d.list !== "object") throw new Error("This file is not an IFFK planner backup.");
    const merged = reconcile({ ...state, list: { ...d.list, ...state.list }, taste: state.taste ?? d.taste ?? undefined, me: state.me ?? d.me ?? undefined }).state;
    const added = Object.keys(merged.list).length - Object.keys(state.list).length;
    save(merged);
    return added;
  },
};
