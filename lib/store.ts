"use client";
import { useSyncExternalStore } from "react";
import { BY_SLUG, FILMS } from "./data";
import type { Taste } from "./taste";
import { mergeDocs, RID, type SyncDoc, type TrustEntry } from "./listsync";
import { validStars } from "./stars";
import { analyticsOff, backendEnabled, deviceId, track } from "./track";
import { BY_ID as SCREENING_BY_ID } from "./schedule";

/**
 * Personal data (picks, ratings, notes, chosen screenings) lives on this device in localStorage.
 * When the person signs in with Google, the same data is also synced to their account (see lib/listsync.ts and
 * components/cloudsync.tsx), so it appears on every device they sign in on.
 *
 * Safety rules:
 * - Nothing in the programme data or the schedule ever writes here; only the person's own taps do.
 * - Each entry also remembers the film's IFFK id and title, so if a film's URL name ever changed after a
 *   data refresh, the entry is re-attached to the right film instead of being lost.
 * - Entries for films that disappear from the programme are kept, not deleted.
 * - If stored data can't be read, it is copied to a backup key before anything new is written.
 * - The previous state is kept under a second key, and the browser is asked to keep storage persistent.
 * - Before a device syncs with a Google account for the first time, its lists are copied to a third key.
 * - Sync only adds or updates films and applies removals made on the person's devices; it never replaces
 *   the whole list with the account's copy.
 */
export type Pick = "must" | "maybe" | "seen" | "skip"; // skip = Not interested
export type Entry = { pick: Pick; added: number; u?: number; stars?: number; note?: string; screening?: string; missed?: string; reserved?: string; id?: string; t?: string;
  /** where you saw it: an IFFK screening's id, or (elsewhere) "YYYY-MM-DD|HH:MM|place" for a showing outside the festival */
  watched?: string; elsewhere?: string }; // u = last changed, for sync; missed / reserved = that screening
export type MyReview = { id?: string; name: string; stars: number; body: string; ts: number; status?: string; edits?: number; verified?: boolean };
type State = { v: 1; list: Record<string, Entry>; del?: Record<string, number>; recent: string[]; taste?: Taste; tasteU?: number; syncedAt?: number; trust?: Record<string, TrustEntry>; me?: { name?: string; canRename?: boolean; renamesLeft?: number; share?: boolean; pub?: boolean; account?: { email: string | null; name: string | null } | null; reviews?: Record<string, MyReview>; photo?: { rid: string; v: string } | null } };

const KEY = "iffk26.v1";
const PREV = "iffk26.v1.prev";
const PRESYNC = "iffk26.v1.presync"; // this device's lists from just before its first sync
const empty: State = { v: 1, list: {}, recent: [] };
let state: State = empty;
let loaded = false;
const subs = new Set<() => void>();


const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const BY_ID = new Map(FILMS.map((f) => [f.id, f]));
const BY_TITLE = new Map(FILMS.map((f) => [norm(f.t), f]));

function stamp(slug: string, e: Entry): Entry {
  const f = BY_SLUG[slug];
  return f ? { ...e, id: f.id, t: f.t } : e;
}
/** Marks an entry as changed now, so the change wins when lists from two devices are merged. */
const touch = (slug: string, e: Entry): Entry => stamp(slug, { ...e, u: Date.now() });
/** Remembers that a film was removed, so the removal reaches the person's other devices. */
const removed = (s: State, slug: string) => ({ ...(s.del ?? {}), [slug]: Date.now() });
const unremoved = (s: State, slug: string) => { if (!s.del?.[slug]) return s.del; const d = { ...s.del }; delete d[slug]; return d; };

const changed = (e: Entry) => Number(e.u ?? e.added ?? 0) || 0;

/** The IFFK screening you were going to, once it has started and you didn't mark it missed: where you most likely saw the film. */
export function plannedShow(e: Entry | undefined): string | undefined {
  const s = e?.screening ? SCREENING_BY_ID[e.screening] : undefined;
  return s && e!.missed !== e!.screening && Date.parse(s.start) <= Date.now() ? e!.screening : undefined;
}
/** Marking a film seen fills in where, from your plan, unless you already said. */
const withWatched = (e: Entry): Entry => (e.pick === "seen" && !e.watched && !e.elsewhere && plannedShow(e) ? { ...e, watched: plannedShow(e) } : e);

/**
 * Re-attach entries whose slug no longer exists; never drop anything.
 * If the same film ends up under both its old and new name (for example, synced from a device still running an
 * older version of the app), the two are combined into one entry under the new name: the newer change wins and
 * anything only the other copy has (a note, rating or screening) is kept.
 */
function reconcile(s: State): { state: State; changed: boolean } {
  const list: Record<string, Entry> = {};
  let dirty = false;
  const orphans: [string, Entry][] = [];
  for (const [slug, e] of Object.entries(s.list)) {
    if (!BY_SLUG[slug]) { orphans.push([slug, e]); continue; }
    const st = stamp(slug, e);
    if (st.id !== e.id || st.t !== e.t) dirty = true;
    list[slug] = st;
  }
  for (const [slug, e] of orphans) {
    const match = (e.id && BY_ID.get(e.id)) || (e.t && BY_TITLE.get(norm(e.t)));
    if (!match) { list[slug] = e; continue; } // film no longer listed: keep it so nothing is lost
    const cur = list[match.s];
    const moved: Entry = { ...e, id: match.id, t: match.t };
    if (!cur) list[match.s] = moved;
    else {
      const [win, other] = changed(moved) > changed(cur) ? [moved, cur] : [cur, moved];
      list[match.s] = { ...win, note: win.note || other.note, stars: win.stars ?? other.stars, screening: win.screening ?? other.screening, added: Math.min(win.added || other.added, other.added || win.added) };
      for (const k of ["note", "stars", "screening"] as const) if (list[match.s][k] === undefined) delete list[match.s][k];
    }
    dirty = true;
  }
  return { state: { ...s, v: 1, list }, changed: dirty };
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

/** For the sync component: read the current state and listen for changes outside React. */
export const getState = () => { load(); return state; };
export const onStoreChange = (f: () => void) => subscribe(f);

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => { load(); return sel(state); }, () => sel(empty));
}

/** Saved films that are no longer in the programme (kept, shown on My festival). */
export const orphans = (s: State) => Object.entries(s.list).filter(([slug]) => !BY_SLUG[slug]).map(([slug, e]) => ({ slug, ...e }));

export const actions = {
  setPick(slug: string, pick: Pick | null) {
    const list = { ...state.list };
    if (pick == null) { delete list[slug]; save({ ...state, list, del: removed(state, slug) }); }
    else { list[slug] = touch(slug, withWatched({ ...(list[slug] ?? { added: Date.now() }), pick })); save({ ...state, list, del: unremoved(state, slug) }); }
    track("pick", slug, pick ?? "none");
    if (typeof navigator !== "undefined" && "vibrate" in navigator) try { navigator.vibrate(8); } catch {}
  },
  /** 1–5 marks the film as seen with that rating; 0 clears the rating but keeps it as seen. */
  setStars(slug: string, stars: number) {
    const cur = state.list[slug] ?? { pick: "seen" as Pick, added: Date.now() };
    const next: Entry = touch(slug, withWatched({ ...cur, pick: "seen" }));
    const v = validStars(stars); // quarter steps, 0.25 to 5
    if (v) next.stars = v;
    else delete next.stars;
    // a public review keeps the stars it was posted with; it only changes through an edit (one allowed)
    save({ ...state, list: { ...state.list, [slug]: next }, del: unremoved(state, slug) });
    track("rate", slug, null, v ?? 0);
  },
  /** Saving your thoughts about a film means you've seen it. */
  setNote(slug: string, note: string) {
    const cur = state.list[slug];
    if (!cur && !note.trim()) return;
    if (!cur || cur.pick !== "seen") track("pick", slug, "seen");
    const base: Entry = cur ?? { pick: "seen", added: Date.now() };
    save({ ...state, list: { ...state.list, [slug]: touch(slug, withWatched({ ...base, pick: "seen", note })) }, del: unremoved(state, slug) });
  },
  /** Choosing a screening keeps the film's existing pick; a film not yet on the list is added as Must see. */
  setScreening(slug: string, screening: string | undefined) {
    const prev = state.list[slug];
    // choosing a screening of a film marked Not interested means you changed your mind: make it Must see
    const cur = prev && prev.pick !== "skip" ? prev : { ...(prev ?? {}), pick: "must" as Pick, added: prev?.added ?? Date.now() };
    const next: Entry = { ...cur, screening };
    delete next.missed; // a new screening starts fresh
    delete next.reserved;
    save({ ...state, list: { ...state.list, [slug]: touch(slug, next) }, del: unremoved(state, slug) });
    track("plan", slug, screening ?? "none");
  },
  /**
   * Where you saw a film you've seen: an IFFK screening's id, somewhere else ("YYYY-MM-DD|HH:MM|place"), or null to clear.
   * Marks the film seen if it wasn't.
   */
  setWatched(slug: string, where: { screening: string } | { elsewhere: string } | null) {
    const cur = state.list[slug] ?? { pick: "seen" as Pick, added: Date.now() };
    const next: Entry = { ...cur, pick: "seen" };
    delete next.watched; delete next.elsewhere;
    if (where && "screening" in where) next.watched = where.screening;
    else if (where) next.elsewhere = where.elsewhere.slice(0, 300);
    else next.watched = "-"; // cleared: don't fill it in from the plan again
    save({ ...state, list: { ...state.list, [slug]: touch(slug, next) }, del: unremoved(state, slug) });
    track("watched", slug, where ? ("screening" in where ? where.screening : "elsewhere") : "none");
  },
  /** You booked a seat for the screening you're going to (in the official IFFK app), or took that back. */
  setReserved(slug: string, reserved: boolean) {
    const cur = state.list[slug];
    if (!cur?.screening) return;
    const next: Entry = { ...cur };
    if (reserved) next.reserved = cur.screening; else delete next.reserved;
    save({ ...state, list: { ...state.list, [slug]: touch(slug, next) } });
    track("reserve", slug, reserved ? cur.screening : "none");
  },
  /** After a screening you were going to: you didn't make it (the film stays on your list, so you can pick another showing). */
  setMissed(slug: string, missed: boolean) {
    const cur = state.list[slug];
    if (!cur?.screening) return;
    const next: Entry = { ...cur };
    if (missed) next.missed = cur.screening; else delete next.missed;
    save({ ...state, list: { ...state.list, [slug]: touch(slug, next) } });
    if (missed) track("missed", slug, cur.screening);
  },
  removeOrphan(slug: string) {
    if (BY_SLUG[slug]) return;
    const list = { ...state.list };
    delete list[slug];
    save({ ...state, list, del: removed(state, slug) });
  },
  pushRecent(q: string) {
    const t = q.trim();
    if (!t) return;
    save({ ...state, recent: [t, ...state.recent.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8) });
  },
  clearRecent() { save({ ...state, recent: [] }); },
  setTaste(taste: Taste) {
    save({ ...state, taste, tasteU: Date.now() });
    track("taste", null, JSON.stringify(taste));
  },
  /** Your reviewer name as the server knows it, and how many more changes are allowed. */
  setReviewer(name: string | null, canRename: boolean, renamesLeft?: number) {
    const me = { ...state.me, canRename };
    if (typeof renamesLeft === "number") me.renamesLeft = renamesLeft; else delete me.renamesLeft;
    if (name) me.name = name; else delete me.name;
    // past reviews on this device show the current name
    if (name && me.reviews) me.reviews = Object.fromEntries(Object.entries(me.reviews).map(([k, r]) => [k, { ...r, name }]));
    save({ ...state, me });
  },
  /** The Google account signed in on this phone (null when signed out). */
  setAccount(account: { email: string | null; name: string | null } | null) { save({ ...state, me: { ...state.me, account, ...(account ? {} : { photo: null }) } }); },
  /** Your profile photo (signed-in reviewers): its reviewer id and version, or null. */
  setPhoto(photo: { rid: string; v: string } | null) { if (JSON.stringify(state.me?.photo ?? null) !== JSON.stringify(photo)) save({ ...state, me: { ...state.me, photo } }); },
  /** Your public reviews as the server has them: the source of truth for which reviews are yours. */
  hydrateReviews(list: { id: string; slug: string; name: string; stars: number; body: string; ts: string; status?: string; edits?: number; verified?: boolean }[]) {
    const reviews = Object.fromEntries(list.map((r) => [r.slug, { id: r.id, name: r.name, stars: r.stars, body: r.body, ts: Date.parse(r.ts) || Date.now(), status: r.status, edits: Number(r.edits ?? 0), verified: r.verified } as MyReview]));
    // on a new phone, reviewed films also come back as seen and rated
    const entries = { ...state.list };
    for (const r of list) {
      const cur = entries[r.slug];
      if (!cur || (cur.pick === "seen" && !cur.stars)) entries[r.slug] = touch(r.slug, { ...(cur ?? { added: Date.now() }), pick: "seen", stars: r.stars, note: cur?.note || r.body });
    }
    save({ ...state, list: entries, me: { ...state.me, reviews } });
  },
  /** Trust a reviewer (their reviews show first on every film), or stop trusting them. */
  setTrust(id: string, name: string, on: boolean) {
    load();
    if (!RID.test(id)) return;
    save({ ...state, trust: { ...state.trust, [id]: { n: name.slice(0, 60), u: Date.now(), ...(on ? {} : { off: 1 as const }) } } });
    track(on ? "trust" : "untrust");
  },
  /** This device's lists in the form that is synced to the Google account. */
  cloudDoc(): SyncDoc {
    load();
    const d: SyncDoc = { list: state.list as SyncDoc["list"], del: state.del ?? {} };
    if (state.taste) { d.taste = state.taste; d.tasteU = state.tasteU ?? 0; }
    if (state.trust && Object.keys(state.trust).length) d.trust = state.trust;
    return d;
  },
  /** Lists brought over from the old web address when this device already had some here: merged film by film. */
  importMoved(old: Partial<State>) {
    load();
    const doc: SyncDoc = { list: (old.list ?? {}) as SyncDoc["list"], del: old.del ?? {} };
    if (old.taste) { doc.taste = old.taste; doc.tasteU = old.tasteU ?? 0; }
    if (old.trust) doc.trust = old.trust;
    const m = mergeDocs(actions.cloudDoc(), doc);
    const r = reconcile({ ...state, list: m.list as Record<string, Entry>, del: m.del }).state;
    const me = old.me || state.me ? { ...old.me, ...state.me, reviews: { ...old.me?.reviews, ...state.me?.reviews }, account: state.me?.account ?? null } : undefined;
    const recent = [...new Set([...state.recent, ...(old.recent ?? [])])].slice(0, 8);
    save({ ...r, taste: (m.taste as Taste | undefined) ?? state.taste, tasteU: m.tasteU ?? state.tasteU, trust: m.trust ?? state.trust, recent, ...(me ? { me } : {}) });
  },
  /** Merges the account's copy into this device (newer change wins, film by film). Returns true if anything changed here. */
  applyCloud(doc: SyncDoc) {
    load();
    // the first time this device syncs, keep a copy of its lists exactly as they were, never overwritten
    try { if (!localStorage.getItem(PRESYNC)) localStorage.setItem(PRESYNC, JSON.stringify({ at: Date.now(), state })); } catch {}
    const mine = actions.cloudDoc();
    const m = mergeDocs(mine, doc);
    const same = JSON.stringify(m.list) === JSON.stringify(mine.list) && JSON.stringify(m.del) === JSON.stringify(mine.del) && JSON.stringify(m.taste ?? null) === JSON.stringify(mine.taste ?? null)
      && JSON.stringify(m.trust ?? null) === JSON.stringify(mine.trust ?? null);
    if (same) { save({ ...state, syncedAt: Date.now() }); return false; }
    const r = reconcile({ ...state, list: m.list as Record<string, Entry>, del: m.del }).state;
    save({ ...r, taste: (m.taste as Taste | undefined) ?? state.taste, tasteU: m.tasteU ?? state.tasteU, trust: m.trust ?? state.trust, syncedAt: Date.now() });
    return true;
  },
  /**
   * Whether "Share as a public review" starts switched on. On unless you switched it off yourself and saved privately.
   * (The older "share" flag was set to off for everyone who ever saved a rating, so it's no longer read.)
   */
  setShareDefault(pub: boolean) { if (state.me?.pub !== pub) save({ ...state, me: { ...state.me, pub } }); },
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
    const now = Date.now();
    const incoming = Object.fromEntries(Object.entries(d.list as Record<string, Entry>).map(([k, e]) => [k, { ...e, u: e.u ?? now }]));
    const merged = reconcile({ ...state, list: { ...incoming, ...state.list }, taste: state.taste ?? d.taste ?? undefined, tasteU: state.taste ? state.tasteU : d.taste ? now : undefined, me: state.me ?? d.me ?? undefined }).state;
    const added = Object.keys(merged.list).length - Object.keys(state.list).length;
    save(merged);
    return added;
  },
};
