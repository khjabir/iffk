import { db, ipHash, json, validDevice } from "@/lib/server/db";
import { sessionAccount } from "@/lib/server/auth";
import { BANNED_MESSAGE, banned, extrasPaused, overQuota } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

const FEEDBACK_KINDS = ["idea", "problem", "love"] as const;
const PER_DEVICE_DAY = 15;
const PER_NETWORK_DAY = 60; // a festival venue shares one network
const ALL_DAY = 1000; // everyone together: a flood from many networks can't fill the database

/**
 * Feedback from the profile page: { d, kind: "idea" | "problem" | "love", body, contact? }.
 * Only the organisers see it, on the insights page. A thank-you ("love") can be sent without a message.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ error: "Feedback isn’t available right now." }, { status: 503 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Couldn’t read that." }, { status: 400 }); }
  if (Array.isArray(b.seen)) return markSeen(q, req, b);
  const kind = String(b.kind ?? "");
  if (!(FEEDBACK_KINDS as readonly string[]).includes(kind)) return json({ error: "Pick what kind of feedback this is." }, { status: 400 });
  const body = String(b.body ?? "").replace(/\s+$/g, "").slice(0, 2000);
  if (kind !== "love" && body.trim().length < 5) return json({ error: "Write a few words so we know what you mean." }, { status: 400 });
  const contact = String(b.contact ?? "").trim().slice(0, 120) || null;
  if (contact && !/^[\w.+-]{1,64}@[\w-]+(\.[\w-]+)+$/.test(contact)) return json({ error: "That email address doesn’t look right. Leave it empty if you don’t need a reply." }, { status: 400 });
  const device = validDevice(b.d) ? String(b.d) : null;
  const ip = await ipHash(req);
  const account = await sessionAccount(q, req).catch(() => null);
  const author = account ? `g:${account.sub}` : null;
  if (await banned(q, { author, device, ip })) return json({ error: BANNED_MESSAGE, code: "banned" }, { status: 403 });
  if (await extrasPaused(q)) return json({ error: "Feedback is paused for now. Please try again later." }, { status: 503 });
  // network first, so rotating made-up phone ids can't create counters endlessly
  if (await overQuota(q, `feedback:ip:${ip}`, 1, PER_NETWORK_DAY) || (device && await overQuota(q, `feedback:d:${device}`, 1, PER_DEVICE_DAY)))
    return json({ error: "Thanks, we’ve had a lot from you today. Try again tomorrow." }, { status: 429 });
  if (await overQuota(q, "feedback:all", 1, ALL_DAY)) return json({ error: "We’ve had a lot of feedback today. Please try again tomorrow." }, { status: 429 });
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 200) || null;
  await q(`INSERT INTO feedback (kind, body, contact, device, author, ip_hash, ua) VALUES ($1, $2, $3, $4, $5, $6, $7)`, [kind, body, contact, device, author, ip, ua]);
  return json({ ok: true });
}

type Q = NonNullable<Awaited<ReturnType<typeof db>>>;
/** The sender: this phone, and the Google account if signed in (feedback sent from another phone of theirs counts too). */
async function sender(q: Q, req: Request, d: unknown) {
  const account = await sessionAccount(q, req).catch(() => null);
  return { device: validDevice(d) ? String(d) : null, author: account ? `g:${account.sub}` : null };
}

/**
 * Replies from the organisers to your feedback, for the Likes page: { replies: [{ id, ts, kind, body, reply, at, seen }] }.
 * The app only asks when the public pulse says this phone has an unread reply, when you open the Likes page after
 * sending feedback, or when you're signed in; one indexed query (partial indexes on replied feedback only).
 */
export async function GET(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ replies: [] });
  const who = await sender(q, req, new URL(req.url).searchParams.get("d"));
  if (!who.device && !who.author) return json({ replies: [] });
  const rows = await q(`SELECT id::text AS id, ts, kind, body, reply, reply_at, reply_seen IS NOT NULL AS seen FROM feedback
    WHERE reply IS NOT NULL AND status <> 'deleted' AND (device = $1 OR author = $2) ORDER BY reply_at DESC LIMIT 30`, [who.device, who.author]);
  return json({ replies: rows.map((r) => ({ id: r.id, ts: r.ts, kind: r.kind, body: r.body, reply: r.reply, at: r.reply_at, seen: !!r.seen })) });
}

/** { d, seen: [ids] }: the sender opened these replies, so the organisers can see they were read. */
async function markSeen(q: Q, req: Request, b: Record<string, unknown>) {
  const ids = (b.seen as unknown[]).map(String).filter((x) => /^\d{1,18}$/.test(x)).slice(0, 30);
  const who = await sender(q, req, b.d);
  if (!ids.length || (!who.device && !who.author)) return json({ ok: true });
  await q(`UPDATE feedback SET reply_seen = now() WHERE id = ANY($1::bigint[]) AND reply IS NOT NULL AND reply_seen IS NULL AND (device = $2 OR author = $3)`, [ids, who.device, who.author]);
  return json({ ok: true });
}
