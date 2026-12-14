import { db, getReviewer, ipHash, json, RID_SQL, saveTags } from "@/lib/server/db";
import { q4, validStars } from "@/lib/stars";
import { TAG_INFO, extractTags } from "@/lib/tags";
import { author, fromPhone } from "@/lib/server/auth";
import { BANNED_MESSAGE, banned, moderate, nameProblem, reviewWindow } from "@/lib/server/guard";
import { BY_SLUG } from "@/lib/server/films";

export const dynamic = "force-dynamic";

/** A review can be edited this many times after it's posted. */
const MAX_EDITS = 1;

const clean = (s: unknown, max: number) =>
  typeof s === "string" ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "";

/**
 * The IFFK audience block for one film. Every public number comes from visible, verified reviews only
 * (written while signed in with Google), never from anonymous usage data, so it can't be inflated without
 * signing in. Unverified reviews (posted before sign-in was required) are still listed, marked as unverified,
 * and counted separately. When the same phone wrote several reviews (under different accounts), they count once.
 * Cached briefly at Vercel's edge.
 */
/** private app ratings are shown on a film page only from this many phones, as they aren't verified */
const APP_MIN = 5;

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const slug = params.get("slug") || "";
  if (!BY_SLUG[slug]) return json({ error: "unknown film" }, { status: 404 });
  // only ?slug= is allowed: extra parameters would make every request a cache miss that reaches the database
  if ([...params.keys()].some((k) => k !== "slug")) return json({ error: "bad request" }, { status: 400, cache: "public, s-maxage=3600" });
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { cache: "public, s-maxage=60" });
  const rows = await q(`SELECT id::text AS id, device, author, name, stars, body, ts, updated, edits, likes, ${RID_SQL()} AS rid, (SELECT a.v FROM avatars a WHERE a.author = reviews.author) AS av FROM reviews
    WHERE slug = $1 AND status = 'visible' ORDER BY ts DESC`, [slug]);
  // one vote per phone: average the reviews written on the same phone
  const perPhone = new Map<string, number[]>();
  const tagPhones = new Map<string, Set<string>>();
  const unverifiedPhones = new Set<string>();
  for (const r of rows) {
    if (!String(r.author).startsWith("g:")) { unverifiedPhones.add(String(r.device)); continue; }
    const ph = String(r.device);
    perPhone.set(ph, [...(perPhone.get(ph) ?? []), Number(r.stars)]);
    for (const t of extractTags(String(r.body))) tagPhones.set(t, (tagPhones.get(t) ?? new Set()).add(ph));
  }
  const votes = [...perPhone.values()].map((v) => q4(v.reduce((a, b) => a + b, 0) / v.length));
  // bar chart buckets: nearest whole star (3.75 counts as 4)
  const dist = [1, 2, 3, 4, 5].map((n) => votes.filter((v) => Math.min(5, Math.max(1, Math.round(v))) === n).length);
  // private star ratings people give when they mark a film as seen (anonymous, one per phone); only shown once there are enough
  const [app] = await q(`SELECT count(*)::int AS n, avg(stars)::float AS avg FROM picks WHERE slug = $1 AND stars IS NOT NULL`, [slug]);
  const appRatings = Number(app?.n) >= APP_MIN ? { count: Number(app.n), avg: Number(app.avg) } : null;
  const tags = [...tagPhones].map(([tag, set]) => ({ tag, n: set.size, tone: TAG_INFO[tag.toLowerCase()].tone })).sort((a, b) => b.n - a.n).slice(0, 8);
  return json({
    enabled: true,
    audience: { count: votes.length, avg: votes.length ? votes.reduce((a, b) => a + b, 0) / votes.length : null, dist, unverified: [...unverifiedPhones].filter((p) => !perPhone.has(p)).length },
    reviews: rows.slice(0, 60).map((r) => ({ id: r.id, name: r.name, stars: r.stars, body: r.body, ts: r.ts, edited: Number(r.edits) > 0, verified: String(r.author).startsWith("g:"), likes: Number(r.likes) || 0, ...(r.rid ? { rid: r.rid } : {}), ...(r.rid && r.av ? { av: r.av } : {}) })),
    tags,
    app: appRatings,
  }, { cache: "public, s-maxage=30, stale-while-revalidate=300" });
}

/**
 * Post or update your review of a film (one per author per film).
 * The author is the signed-in Google account when sign-in is on, otherwise the device.
 * Every review from an author appears under one reviewer name: the name sent is only used
 * for the very first review; after that it can only be changed (once) through /api/reviewer.
 * Signed-in Google accounts can post from any device; without sign-in, reviews are accepted from phones only.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Could not read the review." }, { status: 400 }); }
  const device = clean(b.d, 64), slug = clean(b.slug, 80), body = clean(b.body, 1500);
  const stars = validStars(b.stars) ?? 0; // quarter steps
  if (!/^[\w-]{8,64}$/.test(device) || !BY_SLUG[slug]) return json({ error: "Unknown film." }, { status: 400 });
  const who = await author(q, req, device, b.unverified === true); // without sign-in only when the person chose it
  if ("error" in who) return json({ error: who.error, code: who.code }, { status: who.status });
  // signed-in Google accounts can post from any device; reviews without sign-in stay phone-only
  if (!who.verified && !fromPhone(req)) return json({ error: "Public reviews can only be posted from a phone.", code: "desktop" }, { status: 403 });
  const ip = await ipHash(req);
  if (await banned(q, { author: who.who, device, ip })) return json({ error: BANNED_MESSAGE, code: "banned" }, { status: 403 });
  // the review window (an hour after a film's first screening) only applies to reviews without Google sign-in:
  // a signed-in account may have seen the film elsewhere (another festival, a release, streaming)
  const win = who.verified ? { open: true as const } : reviewWindow(slug);
  if (!win.open) return json({ error: "Public reviews for this film aren’t open yet.", code: "closed", opensAt: win.opensAt }, { status: 403 });
  const reviewer = await getReviewer(q, who.who);
  const name = reviewer?.name ?? clean(b.name, 40);
  if (!reviewer) { const bad = nameProblem(name); if (bad) return json({ error: bad, code: "name" }, { status: 400 }); }
  if (!stars) return json({ error: "Pick a star rating." }, { status: 400 });
  if (body.length < 10) return json({ error: "Write at least a sentence (10 characters)." }, { status: 400 });
  if (/https?:\/\/|www\./i.test(body + name)) return json({ error: "Links aren’t allowed in reviews." }, { status: 400 });

  if (!reviewer) await q(`INSERT INTO reviewers (device, name) VALUES ($1, $2) ON CONFLICT (device) DO NOTHING`, [who.who, name]);
  const [lim] = await q(`SELECT count(*) FILTER (WHERE ip_hash = $1 AND updated > now() - interval '1 day')::int AS ip_day,
                               count(*) FILTER (WHERE author = $2 AND updated > now() - interval '1 hour')::int AS dev_hour,
                               count(*) FILTER (WHERE device = $3 AND updated > now() - interval '1 hour')::int AS phone_hour
                        FROM reviews WHERE ip_hash = $1 OR author = $2 OR device = $3`, [ip, who.who, device]);
  if (Number(lim.ip_day) >= 30 || Number(lim.dev_hour) >= 12 || Number(lim.phone_hour) >= 12) return json({ error: "Too many reviews in a short time. Try again later." }, { status: 429 });

  // One review per person per film, editable once. The version it replaces is kept in review_versions.
  // Posting again after deleting your review counts as that one edit. Reviews hidden by the organisers stay hidden.
  const [cur] = await q(`SELECT id, name, stars, body, status, edits, ts, edited_at, deleted_at, deleted_by FROM reviews WHERE author = $1 AND slug = $2`, [who.who, slug]);
  const out = `id::text AS id, name, stars, body, ts, updated, status, edits, author LIKE 'g:%' AS verified`;
  let row;
  if (cur) {
    if (cur.deleted_by === "admin") return json({ error: "This review was removed by the organisers, so it can’t be posted again.", code: "removed" }, { status: 403 });
    const unchanged = !cur.deleted_at && Number(cur.stars) === stars && String(cur.body) === body;
    if (unchanged) [row] = await q(`SELECT ${out} FROM reviews WHERE id = $1`, [cur.id]);
    else {
      if (Number(cur.edits) >= MAX_EDITS) return json({ error: cur.deleted_at
        ? "You’ve already reviewed this film and edited it once, so it can’t be posted again."
        : "You’ve already edited this review once. You can still delete it.", code: "edited" }, { status: 409 });
      const mod = await moderate(q, who.who, body, name);
      await q(`INSERT INTO review_versions (review_id, version, name, stars, body, status, written) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [cur.id, Number(cur.edits), cur.name, cur.stars, cur.body, cur.deleted_at ? "deleted" : cur.status, cur.edited_at ?? cur.ts]);
      [row] = await q(`UPDATE reviews SET device = $2, name = $3, stars = $4, body = $5, ip_hash = $6, updated = now(), edited_at = now(), edits = edits + 1,
          deleted_at = NULL, deleted_by = NULL, status = CASE WHEN status = 'hidden' THEN 'hidden' ELSE $7 END
        WHERE id = $1 RETURNING ${out}`, [cur.id, device, name, stars, body, ip, mod.status]);
    }
  } else {
    const mod = await moderate(q, who.who, body, name);
    [row] = await q(`INSERT INTO reviews (device, author, slug, name, stars, body, ip_hash, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${out}`,
      [device, who.who, slug, name, stars, body, ip, mod.status]);
  }
  await q(`INSERT INTO picks (device, slug, pick, stars) VALUES ($1, $2, 'seen', $3)
           ON CONFLICT (device, slug) DO UPDATE SET pick = 'seen', stars = EXCLUDED.stars, updated = now()`, [device, slug, stars]);
  await saveTags(q, device, slug, extractTags(body), stars); // public reviews count in tag trends even with usage sharing off
  return json({ ok: true, review: row });
}

/** Older app versions synced star changes to the public review here. Reviews now change only through an edit (max one). */
export async function PATCH() {
  return json({ ok: false, error: "Edit the review to change its stars." }, { status: 410 });
}

/**
 * Delete your own review. Deletes are soft: the review disappears everywhere but is kept (with its history) for moderation.
 * A review hidden by the organisers stays hidden, so posting it again can't bring it back.
 */
export async function DELETE(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const device = clean(b.d, 64), slug = clean(b.slug, 80);
  const who = await author(q, req, device, b.unverified === true);
  if ("error" in who) return json({ error: who.error, code: who.code }, { status: who.status });
  await q(`UPDATE reviews SET deleted_at = now(), deleted_by = 'author', status = CASE WHEN status = 'hidden' THEN 'hidden' ELSE 'deleted' END
           WHERE author = $1 AND slug = $2 AND deleted_at IS NULL`, [who.who, slug]);
  return json({ ok: true });
}
