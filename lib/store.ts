"use client";
import { useSyncExternalStore } from "react";

export type Pick = "must" | "maybe" | "seen";
export type Entry = { pick: Pick; added: number; stars?: number; note?: string; screening?: string };
type State = { list: Record<string, Entry>; recent: string[] };

const KEY = "iffk26.v1";
const empty: State = { list: {}, recent: [] };
let state: State = empty;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s && typeof s === "object") state = { ...empty, ...s };
  } catch {}
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      try { state = { ...empty, ...JSON.parse(e.newValue || "null") }; } catch {}
      subs.forEach((f) => f());
    }
  });
}

function save(next: State) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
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

export const actions = {
  setPick(slug: string, pick: Pick | null) {
    const list = { ...state.list };
    if (pick == null) delete list[slug];
    else list[slug] = { ...(list[slug] ?? { added: Date.now() }), pick };
    save({ ...state, list });
    if (typeof navigator !== "undefined" && "vibrate" in navigator) try { navigator.vibrate(8); } catch {}
  },
  setStars(slug: string, stars: number) {
    const cur = state.list[slug];
    if (!cur) return;
    save({ ...state, list: { ...state.list, [slug]: { ...cur, stars, pick: "seen" } } });
  },
  setNote(slug: string, note: string) {
    const cur = state.list[slug];
    if (!cur) return;
    save({ ...state, list: { ...state.list, [slug]: { ...cur, note } } });
  },
  setScreening(slug: string, screening: string | undefined) {
    const cur = state.list[slug] ?? { pick: "must" as Pick, added: Date.now() };
    save({ ...state, list: { ...state.list, [slug]: { ...cur, screening } } });
  },
  pushRecent(q: string) {
    const t = q.trim();
    if (!t) return;
    save({ ...state, recent: [t, ...state.recent.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8) });
  },
  clearRecent() { save({ ...state, recent: [] }); },
  exportJson() { return JSON.stringify({ app: "iffk-2026-planner", exported: new Date().toISOString(), list: state.list }, null, 2); },
  importJson(text: string) {
    const d = JSON.parse(text);
    if (!d || typeof d.list !== "object") throw new Error("This file is not an IFFK planner export.");
    save({ ...state, list: { ...state.list, ...d.list } });
    return Object.keys(d.list).length;
  },
};
