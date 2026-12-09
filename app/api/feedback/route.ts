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
