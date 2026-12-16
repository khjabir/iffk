/**
 * Merging two copies of someone's lists (this phone and their Google account), used by both the app and the server.
 *
 * - Each film entry carries `u`, when it was last changed on any device. The newer change wins, film by film,
 *   so editing different films on two devices never loses anything.
 * - Removing a film leaves a small marker in `del` with the time it was removed, so the removal reaches other
 *   devices instead of the film coming back from their copy. Adding the film again later wins over the marker.
 * - Taste is one block with its own time, `tasteU`; the newer one wins.
 * Merging is order-independent and can be repeated safely, so devices can sync whenever they like.
 */
import { validStars } from "./stars";

export type SyncEntry = { pick?: string; added?: number; u?: number; [k: string]: unknown };
/** A reviewer you trust (id = their public reviewer id), or one you stopped trusting (off), with when it changed. */
export type TrustEntry = { n: string; u: number; off?: 1 };
export type SyncDoc = { list: Record<string, SyncEntry>; del: Record<string, number>; taste?: unknown; tasteU?: number; trust?: Record<string, TrustEntry> };
export const RID = /^[0-9a-f]{12}$/;

export const emptyDoc = (): SyncDoc => ({ list: {}, del: {} });

/** When an entry was last changed (older entries have no `u`, so fall back to when they were added). */
export const changedAt = (e: SyncEntry | undefined) => (e ? Number(e.u ?? e.added ?? 0) || 0 : 0);

const has = (v: unknown) => v != null && v !== "";

/**
 * One film's entry from two copies. Normally the newer change wins.
 * Entries saved before sync existed have no change time (only when the film was first added), so for those the
 * two copies are combined instead: "seen" beats a shortlist (watching it actually happened), and a rating, note
 * or screening that only one copy has is kept.
 */
function pickEntry(ea: SyncEntry | undefined, eb: SyncEntry | undefined): SyncEntry | undefined {
  if (!ea || !eb) return ea ?? eb;
  let [win, lose] = changedAt(eb) > changedAt(ea) ? [eb, ea] : [ea, eb];
  if (ea.u != null && eb.u != null) return win;
  if (lose.pick === "seen" && win.pick !== "seen") [win, lose] = [lose, win];
  const out: SyncEntry = { ...win };
  for (const k of ["stars", "note", "screening", "watched", "elsewhere"]) if (!has(out[k]) && has(lose[k])) out[k] = lose[k];
  const added = [ea.added, eb.added].filter((x): x is number => Number.isFinite(x) && (x as number) > 0);
  if (added.length) out.added = Math.min(...added);
  return out;
}

export function mergeDocs(a: SyncDoc, b: SyncDoc): SyncDoc {
  const list: Record<string, SyncEntry> = {};
  const del: Record<string, number> = {};
  const slugs = new Set([...Object.keys(a.list), ...Object.keys(b.list), ...Object.keys(a.del), ...Object.keys(b.del)]);
  for (const s of slugs) {
    const ea = a.list[s], eb = b.list[s];
    let e = pickEntry(ea, eb);
    const removed = Math.max(a.del[s] ?? 0, b.del[s] ?? 0);
    if (e && removed && removed >= changedAt(e)) e = undefined;
    if (e) list[s] = e;
    else if (removed) del[s] = removed;
  }
  const useB = (b.tasteU ?? 0) > (a.tasteU ?? 0) || (a.taste == null && b.taste != null);
  const out: SyncDoc = { list, del };
  const t = useB ? b : a;
  if (t.taste != null) { out.taste = t.taste; out.tasteU = t.tasteU ?? 0; }
  // trusted reviewers: person by person, the newer change wins (turning trust off is kept as a marker so it syncs)
  const trust: Record<string, TrustEntry> = {};
  for (const id of new Set([...Object.keys(a.trust ?? {}), ...Object.keys(b.trust ?? {})])) {
    const x = a.trust?.[id], y = b.trust?.[id];
    trust[id] = !x ? y! : !y ? x : y.u > x.u ? y : x;
  }
  if (Object.keys(trust).length) out.trust = trust;
  return out;
}

const LIMITS = { films: 3000, removed: 5000, text: 4000 };
/** A device with its clock set ahead must not make its changes win for days: times in the future count as now. */
const time = (v: unknown) => Math.min(Number(v), Date.now() + 5 * 60_000);

/** Checks a copy sent by an app before it is merged; returns null when it isn't a valid list. */
export function cleanDoc(x: unknown): SyncDoc | null {
  if (!x || typeof x !== "object") return null;
  const d = x as Record<string, unknown>;
  if (!d.list || typeof d.list !== "object" || Array.isArray(d.list)) return null;
  const list: Record<string, SyncEntry> = {};
  for (const [slug, raw] of Object.entries(d.list as Record<string, unknown>).slice(0, LIMITS.films)) {
    if (!/^[a-z0-9-]{1,120}$/.test(slug) || !raw || typeof raw !== "object") continue;
    const e = raw as Record<string, unknown>;
    if (!["must", "maybe", "seen", "skip"].includes(String(e.pick))) continue;
    const entry: SyncEntry = { pick: String(e.pick) };
    for (const k of ["added", "u"] as const) if (Number.isFinite(e[k])) entry[k] = time(e[k]);
    const st = validStars(e.stars);
    if (st) entry.stars = st;
    for (const k of ["note", "screening", "missed", "reserved", "id", "t", "watched", "elsewhere"]) if (typeof e[k] === "string") entry[k] = (e[k] as string).slice(0, LIMITS.text);
    list[slug] = entry;
  }
  const del: Record<string, number> = {};
  if (d.del && typeof d.del === "object") {
    for (const [slug, t] of Object.entries(d.del as Record<string, unknown>).slice(0, LIMITS.removed)) {
      if (/^[a-z0-9-]{1,120}$/.test(slug) && Number.isFinite(t)) del[slug] = time(t);
    }
  }
  const out: SyncDoc = { list, del };
  if (d.taste && typeof d.taste === "object" && JSON.stringify(d.taste).length < 20000) {
    out.taste = d.taste;
    out.tasteU = Number.isFinite(d.tasteU) ? time(d.tasteU) : 0;
  }
  if (d.trust && typeof d.trust === "object" && !Array.isArray(d.trust)) {
    const trust: Record<string, TrustEntry> = {};
    for (const [id, raw] of Object.entries(d.trust as Record<string, unknown>).slice(0, 300)) {
      const e = raw as Record<string, unknown>;
      if (!RID.test(id) || !e || typeof e !== "object" || !Number.isFinite(e.u)) continue;
      trust[id] = { n: typeof e.n === "string" ? e.n.slice(0, 60) : "", u: time(e.u), ...(e.off ? { off: 1 as const } : {}) };
    }
    if (Object.keys(trust).length) out.trust = trust;
  }
  return out;
}
