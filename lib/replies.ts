"use client";
import { useSyncExternalStore } from "react";
import { getState } from "./store";
import { pulseReplyHints } from "./pulse";
import { backendEnabled, deviceId } from "./track";

/**
 * Replies from the people who make the app to feedback you sent, shown on the Likes page and counted on the heart.
 *
 * Kept on the phone. The server is only asked when it can have something for you: the (CDN-cached) pulse lists
 * hashed phones with an unread reply, so everyone else never asks; and when you open the Likes page after sending
 * feedback from this phone, or while signed in (feedback sent from your other phones).
 */
export type Reply = { id: string; ts: string; kind: "idea" | "problem" | "love"; body: string; reply: string; at: string; seen?: boolean };
type Saved = { at: number; r: Reply[]; seen: string[] };

const KEY = "iffk26.replies";
const SENT = "iffk26.fbsent";
const FRESH_MS = 10 * 60e3;

let saved: Saved | null = null;
let snap: { list: Reply[]; unseen: number; seen: string[] } | null = null;
const subs = new Set<() => void>();
let inflight: Promise<void> | null = null;

function read(): Saved {
  if (saved) return saved;
  try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
  return (saved ??= { at: 0, r: [], seen: [] });
}
function write(s: Saved) {
  saved = s; snap = null;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
  subs.forEach((f) => f());
}
const EMPTY = { list: [] as Reply[], unseen: 0, seen: [] as string[] };
function compute() {
  if (snap) return snap;
  const s = read();
  return (snap = { list: s.r, unseen: s.r.filter((x) => !s.seen.includes(x.id)).length, seen: s.seen });
}

/** The feedback form calls this after sending, so the Likes page knows to look for replies. */
export function noteFeedbackSent() { try { localStorage.setItem(SENT, String(Date.now())); } catch {} }
const sentHere = () => { try { return !!localStorage.getItem(SENT); } catch { return false; } };

async function myHint() {
  const data = new TextEncoder().encode(`fb|${deviceId()}`);
  const h = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
}

function fetchReplies(): Promise<void> {
  inflight ??= (async () => {
    if (!(await backendEnabled())) return;
    const r = await fetch(`/api/feedback/?d=${encodeURIComponent(deviceId())}`, { cache: "no-store" });
    if (!r.ok) return;
    const d = await r.json();
    if (!Array.isArray(d.replies)) return;
    const cur = read();
    // a reply already opened on another phone counts as seen here too
    const seen = [...new Set([...cur.seen, ...d.replies.filter((x: Reply) => x.seen).map((x: Reply) => x.id)])];
    write({ at: Date.now(), r: d.replies, seen });
  })().catch(() => {}).finally(() => { inflight = null; });
  return inflight;
}

/** On app open: ask only if the pulse says this phone has an unread reply (at most every 10 minutes). */
export async function checkReplies() {
  if (typeof window === "undefined" || !crypto?.subtle) return;
  try {
    const hints = await pulseReplyHints();
    if (!hints.length || Date.now() - read().at < FRESH_MS) return;
    if (hints.includes(await myHint())) await fetchReplies();
  } catch {}
}

/** Opening the Likes page: ask if you've sent feedback from here, are signed in, or have replies already. */
export function refreshReplies() {
  if (typeof window === "undefined") return Promise.resolve();
  if (!sentHere() && !getState().me?.account && !read().r.length) return checkReplies();
  return fetchReplies();
}

/** You've read your replies: the heart's count clears, and the organisers see they were read. */
export function markRepliesSeen() {
  const s = read();
  const fresh = s.r.filter((x) => !s.seen.includes(x.id)).map((x) => x.id);
  if (!fresh.length) return;
  write({ ...s, seen: [...s.seen, ...fresh] });
  fetch("/api/feedback/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ d: deviceId(), seen: fresh }), keepalive: true }).catch(() => {});
}

export function useReplies() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, compute, () => EMPTY);
}
