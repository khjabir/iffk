import { db, ipHash, json, validDevice } from "@/lib/server/db";
import { sessionAccount } from "@/lib/server/auth";
import { BANNED_MESSAGE, banned, extrasPaused, overQuota } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

const FEEDBACK_KINDS = ["idea", "problem", "love", "note"] as const; // note = a reply to the developer's thank-you note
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
  if (b.fid != null) return answer(q, req, b);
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
  // last = the team's latest message (the first reply, or a later one): what makes a conversation unread again
  const rows = await q(`SELECT f.id::text AS id, f.ts, f.kind, f.body, f.reply, f.reply_at, f.reply_seen IS NOT NULL AS seen,
      (SELECT coalesce(json_agg(json_build_object('w', t.who, 'b', t.body, 't', t.ts) ORDER BY t.ts), '[]'::json) FROM feedback_thread t WHERE t.fid = f.id) AS thread,
      greatest(f.reply_at, (SELECT max(t.ts) FROM feedback_thread t WHERE t.fid = f.id AND t.who = 'team')) AS last
    FROM feedback f WHERE f.reply IS NOT NULL AND f.status <> 'deleted' AND (f.device = $1 OR f.author = $2)
    ORDER BY greatest(f.reply_at, f.thread_at, (SELECT max(t.ts) FROM feedback_thread t WHERE t.fid = f.id)) DESC NULLS LAST LIMIT 30`, [who.device, who.author]);
  return json({ replies: rows.map((r) => ({ id: r.id, ts: r.ts, kind: r.kind, body: r.body, reply: r.reply, at: r.reply_at, last: r.last, seen: !!r.seen, thread: r.thread ?? [] })) });
}

/** { d, seen: [ids] }: the sender opened these replies, so the organisers can see they were read. */
async function markSeen(q: Q, req: Request, b: Record<string, unknown>) {
  const ids = (b.seen as unknown[]).map(String).filter((x) => /^\d{1,18}$/.test(x)).slice(0, 30);
  const who = await sender(q, req, b.d);
  if (!ids.length || (!who.device && !who.author)) return json({ ok: true });
  await q(`UPDATE feedback SET reply_seen = now() WHERE id = ANY($1::bigint[]) AND reply IS NOT NULL AND reply_seen IS NULL AND (device = $2 OR author = $3)`, [ids, who.device, who.author]);
  return json({ ok: true });
}

const PER_THREAD = 30; // answers from the sender in one conversation

/**
 * { d, fid, body }: the sender answers the team's reply, in the same conversation. Only on their own feedback, and only
 * once the team has replied; it shows up as new on the insights page's Feedback tab.
 */
async function answer(q: Q, req: Request, b: Record<string, unknown>) {
  const fid = String(b.fid);
  const body = String(b.body ?? "").trim().slice(0, 2000);
  if (!/^\d{1,18}$/.test(fid) || body.length < 2) return json({ error: "Write a few words first." }, { status: 400 });
  const who = await sender(q, req, b.d);
  if (!who.device && !who.author) return json({ error: "Couldn’t send that." }, { status: 400 });
  const ip = await ipHash(req);
  if (await banned(q, { author: who.author, device: who.device, ip })) return json({ error: BANNED_MESSAGE, code: "banned" }, { status: 403 });
  if (await overQuota(q, `feedback:ip:${ip}`, 1, PER_NETWORK_DAY) || (who.device && await overQuota(q, `feedback:d:${who.device}`, 1, PER_DEVICE_DAY)))
    return json({ error: "Thanks, we’ve had a lot from you today. Try again tomorrow." }, { status: 429 });
  const [f] = await q(`SELECT (SELECT count(*) FROM feedback_thread t WHERE t.fid = f.id AND t.who = 'user')::int AS n FROM feedback f
    WHERE f.id = $1 AND f.reply IS NOT NULL AND f.status <> 'deleted' AND (f.device = $2 OR f.author = $3)`, [fid, who.device, who.author]);
  if (!f) return json({ error: "Couldn’t find that conversation." }, { status: 404 });
  if (Number(f.n) >= PER_THREAD) return json({ error: "This conversation is full. Send new feedback from your profile instead." }, { status: 429 });
  const [t] = await q(`INSERT INTO feedback_thread (fid, who, body) VALUES ($1, 'user', $2) RETURNING ts`, [fid, body]);
  await q(`UPDATE feedback SET thread_at = now(), status = 'new' WHERE id = $1`, [fid]);
  return json({ ok: true, ts: t.ts });
}
