import { checkAdmin } from "@/lib/server/admin";
import { db, json } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/** All feedback, newest first, with counts by kind. */
export async function GET(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = (await db())!;
  const rows = await q(`SELECT f.id::text AS id, f.ts, f.kind, f.body, f.contact, f.status, f.ua, f.reply, f.reply_at, f.reply_seen,
      (f.device IS NOT NULL OR f.author IS NOT NULL) AS can_reply,
      f.author LIKE 'g:%' AS signed_in, a.email AS account_email, left(md5(coalesce(f.author, f.device, f.ip_hash, '')), 6) AS who
    FROM feedback f LEFT JOIN accounts a ON f.author = 'g:' || a.sub
    WHERE f.status <> 'deleted' ORDER BY f.ts DESC LIMIT 2000`);
  const [c] = await q(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'new')::int AS new,
      count(*) FILTER (WHERE kind = 'love')::int AS love, count(*) FILTER (WHERE kind = 'idea')::int AS idea, count(*) FILTER (WHERE kind = 'problem')::int AS problem,
      count(reply)::int AS replied, count(reply_seen)::int AS reply_read
    FROM feedback WHERE status <> 'deleted'`);
  return json({ feedback: rows, counts: c });
}

/**
 * { id, status: "new" | "read" | "done" | "deleted" }, or { all: "read" } to mark everything new as read,
 * or { id, reply } to reply in the app (empty reply = take it back). The sender sees it under the heart.
 */
export async function POST(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = (await db())!;
  const b = await req.json().catch(() => ({}));
  if (b.all === "read") { await q(`UPDATE feedback SET status = 'read' WHERE status = 'new'`); return json({ ok: true }); }
  if (typeof b.reply === "string" && /^\d+$/.test(String(b.id))) {
    const reply = b.reply.trim().slice(0, 2000);
    if (reply) await q(`UPDATE feedback SET reply = $2, reply_at = now(), reply_seen = NULL, status = CASE WHEN status = 'new' THEN 'read' ELSE status END WHERE id = $1`, [b.id, reply]);
    else await q(`UPDATE feedback SET reply = NULL, reply_at = NULL, reply_seen = NULL WHERE id = $1`, [b.id]);
    return json({ ok: true });
  }
  if (!["new", "read", "done", "deleted"].includes(b.status) || !/^\d+$/.test(String(b.id))) return json({ error: "bad request" }, { status: 400 });
  await q(`UPDATE feedback SET status = $2 WHERE id = $1`, [b.id, b.status]);
  return json({ ok: true });
}
