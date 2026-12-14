import { canRename, db, getReviewer, json, renamesLeft, RID_SQL } from "@/lib/server/db";
import { author } from "@/lib/server/auth";
import { BANNED_MESSAGE, banned, nameProblem } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

const clean = (s: unknown) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 40) : "");

/** Your reviewer name: { name, canRename } (name is null until your first review or until you set one). */
export async function GET(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false });
  const who = await author(q, req, new URL(req.url).searchParams.get("d"));
  if ("error" in who) return json({ name: null, canRename: true, signIn: who.code === "signin" });
  const r = await getReviewer(q, who.who);
  // your public reviews, so a new phone (or a cleared app) shows them as yours
  const reviews = await q(`SELECT id::text AS id, slug, name, stars, body, ts, status, edits, author LIKE 'g:%' AS verified FROM reviews WHERE author = $1 AND deleted_at IS NULL ORDER BY ts DESC LIMIT 500`, [who.who]);
  // your profile photo, if you've added one (signed-in reviewers only)
  const [ph] = who.verified ? await q(`SELECT v, ${RID_SQL("author")} AS rid FROM avatars WHERE author = $1`, [who.who]) : [];
  return json({ name: r?.name ?? null, canRename: canRename(r, who.verified), renamesLeft: renamesLeft(r, who.verified), verified: who.verified, reviews, photo: ph ? { rid: ph.rid, v: ph.v } : null });
}

/**
 * Set your reviewer name, or change it. The first name is free. After that, signed-in people can change it twice
 * and everyone else once; the new name replaces the old one on all your past reviews.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const name = clean(b.name);
  const w = await author(q, req, b.d);
  if ("error" in w) return json({ error: w.error, code: w.code }, { status: w.status });
  const who = w.who;
  const bad = nameProblem(name);
  if (bad) return json({ error: bad }, { status: 400 });
  if (await banned(q, { author: who })) return json({ error: BANNED_MESSAGE, code: "banned" }, { status: 403 });
  const cur = await getReviewer(q, who);
  if (!cur) {
    await q(`INSERT INTO reviewers (device, name) VALUES ($1, $2) ON CONFLICT (device) DO NOTHING`, [who, name]);
    return json({ ok: true, name, canRename: true, renamesLeft: renamesLeft(null, w.verified) });
  }
  if (cur.name === name) return json({ ok: true, name, canRename: canRename(cur, w.verified), renamesLeft: renamesLeft(cur, w.verified) });
  if (!canRename(cur, w.verified)) return json({ error: w.verified ? "You’ve already changed your name twice, which is the limit."
    : "You’ve already changed your name once. Sign in with Google to change it again." }, { status: 409 });
  await q(`UPDATE reviewers SET name = $2, renamed = renamed + 1, updated = now() WHERE device = $1`, [who, name]);
  await q(`UPDATE reviews SET name = $2 WHERE author = $1`, [who, name]);
  const left = renamesLeft({ renamed: cur.renamed + 1 }, w.verified);
  return json({ ok: true, name, canRename: left > 0, renamesLeft: left });
}
