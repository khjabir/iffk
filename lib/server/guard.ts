import "server-only";
import type { Q } from "./db";
import { BY_SLUG, SCHEDULE } from "./films";
import { reviewsOpenAt } from "@/lib/reviewwindow";

/**
 * Abuse protection shared by the API routes: daily quotas, bans, a storage guard,
 * reserved names, the review window and the moderation hold queue.
 */

/** Adds n to today's counter for key and says whether it went over the limit. One query. */
export async function overQuota(q: Q, key: string, n: number, limit: number) {
  const [r] = await q(`INSERT INTO quotas (key, n) VALUES ($1, $2) ON CONFLICT (key, day) DO UPDATE SET n = quotas.n + EXCLUDED.n RETURNING n`, [key, n]);
  return Number(r.n) > limit;
}
export async function quotaUsed(q: Q, key: string) {
  const [r] = await q(`SELECT n FROM quotas WHERE key = $1 AND day = current_date`, [key]);
  return r ? Number(r.n) : 0;
}

export type BanKind = "author" | "device" | "ip";
/** The first matching ban for any of the given identities, if one exists. */
export async function banned(q: Q, ids: Partial<Record<BanKind, string | null | undefined>>) {
  const pairs = Object.entries(ids).filter(([, v]) => v) as [BanKind, string][];
  if (!pairs.length) return null;
  const where = pairs.map((_, i) => `(kind = $${i * 2 + 1} AND value = $${i * 2 + 2})`).join(" OR ");
  const [r] = await q(`SELECT kind, reason FROM bans WHERE ${where} LIMIT 1`, pairs.flat());
  return r ? { kind: String(r.kind), reason: (r.reason as string) ?? null } : null;
}
export const BANNED_MESSAGE = "This account can’t post or report reviews. If you think this is a mistake, contact the festival app’s organiser.";

/**
 * Storage guard: Neon Free stops all writes at 1 GB, which would also stop reviews.
 * Above this size, anonymous usage events are no longer stored, so reviews keep working.
 */
const EVENT_STORAGE_LIMIT = 850 * 1024 * 1024;
let sizeCache: { at: number; bytes: number } | null = null;
export async function dbBytes(q: Q, fresh = false) {
  if (!fresh && sizeCache && Date.now() - sizeCache.at < 10 * 60 * 1000) return sizeCache.bytes;
  const [r] = await q(`SELECT pg_database_size(current_database())::float AS b`);
  sizeCache = { at: Date.now(), bytes: Number(r.b) };
  return sizeCache.bytes;
}
export const eventsPaused = async (q: Q) => (await dbBytes(q)) > EVENT_STORAGE_LIMIT;
/**
 * Above 920 MB, everything except reviews and sign-in stops growing the database (feedback, list sync,
 * catch-up syncs), so the last ~100 MB under Neon's 1 GB limit is kept for reviews.
 */
const EXTRA_STORAGE_LIMIT = 920 * 1024 * 1024;
export const extrasPaused = async (q: Q) => (await dbBytes(q)) > EXTRA_STORAGE_LIMIT;
export const STORAGE_LIMIT_BYTES = EVENT_STORAGE_LIMIT;

/** Names that would pass for the festival, its organisers or staff. */
const RESERVED = /\b(iffk|official|admin|administrator|moderator|mod|staff|team|ksca|chalachitra|chalachithra|akademy|academy|organi[sz]er|organi[sz]ing|jury|festival director|delegate cell|support|verified)\b/i;
export function nameProblem(name: string) {
  if (name.length < 2) return "Use at least 2 characters.";
  if (/https?:\/\/|www\.|\.(com|in|net|org)\b/i.test(name)) return "Links aren’t allowed in names.";
  if (RESERVED.test(name)) return "That name could be mistaken for the festival or its staff. Please use your own name.";
  return null;
}

/**
 * Reviews without Google sign-in only open once a film has screened (production only, so previews and local testing
 * stay open). Signed-in accounts can review any time: they may have seen the film elsewhere.
 */
export function reviewWindow(slug: string): { open: true } | { open: false; opensAt: string } {
  if (!gateActive() || !BY_SLUG[slug]) return { open: true };
  const at = reviewsOpenAt(slug, SCHEDULE);
  return !at || Date.now() >= at.getTime() ? { open: true } : { open: false, opensAt: at.toISOString() };
}
export const gateActive = () =>
  process.env.REVIEWS_ALWAYS_OPEN !== "1" && (process.env.VERCEL_ENV === "production" || process.env.REVIEWS_GATE === "1");

/** Built-in words that send a review to the hold queue; more can be added on the admin page. */
const HOLD_WORDS = ["fuck", "fucking", "shit", "bitch", "bastard", "asshole", "cunt", "dick", "whore", "slut", "motherfucker", "myre", "myru", "poori", "pooru", "thayoli", "kunna", "punda", "kazhuveri"];

export type ModerationMode = "open" | "first" | "all";
export async function moderationSettings(q: Q): Promise<{ mode: ModerationMode; words: string[] }> {
  const rows = await q(`SELECT key, value FROM settings WHERE key IN ('moderation_mode', 'hold_words')`);
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const mode = (["open", "first", "all"].includes(m.moderation_mode as string) ? m.moderation_mode : "open") as ModerationMode;
  const words = String(m.hold_words ?? "").split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);
  return { mode, words };
}

/** "visible", or "pending" with the reason, for a new or edited review. */
export async function moderate(q: Q, who: string, body: string, name: string): Promise<{ status: "visible" | "pending"; reason?: string }> {
  const { mode, words } = await moderationSettings(q);
  const text = ` ${`${name} ${body}`.toLowerCase().replace(/[^a-zഀ-ൿ]+/g, " ")} `;
  const hit = [...HOLD_WORDS, ...words].find((w) => text.includes(` ${w} `));
  if (hit) return { status: "pending", reason: "words" };
  if (mode === "all") return { status: "pending", reason: "all" };
  if (mode === "first") {
    const [r] = await q(`SELECT count(*) FILTER (WHERE status = 'visible')::int AS ok FROM reviews WHERE author = $1`, [who]);
    if (!Number(r.ok)) return { status: "pending", reason: "first" };
  }
  return { status: "visible" };
}

/** Constant-time string comparison (for passcodes). */
export function sameString(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
