import { checkAdmin } from "@/lib/server/admin";
import { db, json, type Q } from "@/lib/server/db";
import { dbBytes, moderationSettings, STORAGE_LIMIT_BYTES, type BanKind } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

/** Safety settings, bans and database size for the admin page. */
export async function GET(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = (await db())!;
  const bans = await q(`SELECT kind, value, reason, created FROM bans ORDER BY created DESC LIMIT 500`);
  return json({ settings: await moderationSettings(q), bans, storage: { bytes: await dbBytes(q, true), eventLimit: STORAGE_LIMIT_BYTES, max: 1024 ** 3 } });
}

/** Find the author, phone and network behind a review, or behind a reviewer (their latest review). */
async function target(q: Q, b: { reviewId?: unknown; who?: unknown }) {
  if (b.reviewId != null) {
    const [r] = await q(`SELECT author, device, ip_hash FROM reviews WHERE id = $1`, [Number(b.reviewId)]);
    return r as { author: string; device: string; ip_hash: string | null } | undefined;
  }
  if (typeof b.who === "string" && /^[0-9a-f]{32}$/.test(b.who)) {
    const [r] = await q(`SELECT author, device, ip_hash FROM reviews WHERE md5(author) = $1 ORDER BY updated DESC LIMIT 1`, [b.who]);
    return r as { author: string; device: string; ip_hash: string | null } | undefined;
  }
}

/**
 * { action: "ban", kind: "author" | "device" | "ip", reviewId | who, reason }: bans and hides everything they posted.
 * { action: "unban", kind, value }
 * { action: "rename", who, name }: the admin sets a reviewer's name (doesn't use up their own change).
 * { action: "removePhoto", who }: removes a reviewer's profile photo.
 * { action: "settings", mode: "open" | "first" | "all", words: "comma or line separated" }
 */
export async function POST(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = (await db())!;
  const b = await req.json().catch(() => ({}));
  if (b.action === "ban") {
    const kind = b.kind as BanKind;
    if (!["author", "device", "ip"].includes(kind)) return json({ error: "bad kind" }, { status: 400 });
    const t = await target(q, b);
    const value = t && (kind === "author" ? t.author : kind === "device" ? t.device : t.ip_hash);
    if (!value) return json({ error: "Nothing to ban for that review." }, { status: 400 });
    await q(`INSERT INTO bans (kind, value, reason) VALUES ($1, $2, $3) ON CONFLICT (kind, value) DO UPDATE SET reason = EXCLUDED.reason`, [kind, value, String(b.reason ?? "").slice(0, 200) || null]);
    const col = kind === "author" ? "author" : kind === "device" ? "device" : "ip_hash";
    const [r] = await q(`WITH h AS (UPDATE reviews SET status = 'hidden' WHERE ${col} = $1 AND status IN ('visible', 'pending') RETURNING 1) SELECT count(*)::int AS n FROM h`, [value]);
    if (kind === "author" && value.startsWith("g:")) await q(`DELETE FROM sessions WHERE sub = $1`, [value.slice(2)]);
    if (kind === "author") await q(`DELETE FROM avatars WHERE author = $1`, [value]);
    return json({ ok: true, hidden: r.n });
  }
  if (b.action === "unban") {
    await q(`DELETE FROM bans WHERE kind = $1 AND value = $2`, [String(b.kind), String(b.value)]);
    return json({ ok: true });
  }
  if (b.action === "rename") {
    const t = await target(q, b);
    const name = String(b.name ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!t || name.length < 2) return json({ error: "Pick a reviewer and a name of 2 or more characters." }, { status: 400 });
    await q(`INSERT INTO reviewers (device, name) VALUES ($1, $2) ON CONFLICT (device) DO UPDATE SET name = EXCLUDED.name, updated = now()`, [t.author, name]);
    await q(`UPDATE reviews SET name = $2 WHERE author = $1`, [t.author, name]);
    return json({ ok: true });
  }
  if (b.action === "removePhoto") {
    const t = await target(q, b);
    if (!t) return json({ error: "Pick a reviewer." }, { status: 400 });
    const [r] = await q(`WITH d AS (DELETE FROM avatars WHERE author = $1 RETURNING 1) SELECT count(*)::int AS n FROM d`, [t.author]);
    return json({ ok: true, removed: r.n });
  }
  if (b.action === "settings") {
    const mode = ["open", "first", "all"].includes(b.mode) ? b.mode : "open";
    const words = String(b.words ?? "").split(/[,\n]/).map((w: string) => w.trim().toLowerCase()).filter(Boolean).slice(0, 500).join("\n");
    await q(`INSERT INTO settings (key, value) VALUES ('moderation_mode', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [mode]);
    await q(`INSERT INTO settings (key, value) VALUES ('hold_words', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [words]);
    return json({ ok: true });
  }
  return json({ error: "unknown action" }, { status: 400 });
}
