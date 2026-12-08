import { db, getReviewer, ipHash, json, saveTags } from "@/lib/server/db";
import { TAG_INFO, extractTags } from "@/lib/tags";
import { author, fromPhone } from "@/lib/server/auth";
import { BY_SLUG } from "@/lib/server/films";

export const dynamic = "force-dynamic";

const clean = (s: unknown, max: number) =>
  typeof s === "string" ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "";

/** Audience ratings and visible reviews for one film. Cached briefly at Vercel's edge so busy films cost almost nothing. */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug") || "";
  if (!BY_SLUG[slug]) return json({ error: "unknown film" }, { status: 404 });
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { cache: "public, s-maxage=60" });
  const [agg] = await q(`SELECT count(stars)::int AS n, avg(stars)::float AS avg,
      count(*) FILTER (WHERE stars = 1)::int AS s1, count(*) FILTER (WHERE stars = 2)::int AS s2, count(*) FILTER (WHERE stars = 3)::int AS s3,
      count(*) FILTER (WHERE stars = 4)::int AS s4, count(*) FILTER (WHERE stars = 5)::int AS s5,
      count(*) FILTER (WHERE pick IN ('must', 'maybe'))::int AS shortlisted, count(*) FILTER (WHERE pick = 'seen')::int AS seen
    FROM picks WHERE slug = $1`, [slug]);
  const reviews = await q(`SELECT id::text AS id, name, stars, body, ts, updated FROM reviews WHERE slug = $1 AND status = 'visible' ORDER BY ts DESC LIMIT 60`, [slug]);
  // what festival-goers say: how many people used each suggested hashtag for this film
  const counts = new Map<string, number>();
  for (const r of await q(`SELECT tags FROM film_tags WHERE slug = $1`, [slug]))
    for (const t of String(r.tags).split(",")) if (TAG_INFO[t.toLowerCase()]) counts.set(t, (counts.get(t) ?? 0) + 1);
  const tags = [...counts].map(([tag, n]) => ({ tag, n, tone: TAG_INFO[tag.toLowerCase()].tone })).sort((a, b) => b.n - a.n).slice(0, 8);
  return json({
    enabled: true,
    audience: { count: agg.n, avg: agg.avg, dist: [agg.s1, agg.s2, agg.s3, agg.s4, agg.s5], shortlisted: agg.shortlisted, seen: agg.seen },
    reviews, tags,
  }, { cache: "public, s-maxage=30, stale-while-revalidate=300" });
}

/**
 * Post or update your review of a film (one per author per film).
 * The author is the signed-in Google account when sign-in is on, otherwise the device.
 * Every review from an author appears under one reviewer name: the name sent is only used
 * for the very first review; after that it can only be changed (once) through /api/reviewer.
 * Reviews are accepted from phones only.
 */
export async function POST(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Could not read the review." }, { status: 400 }); }
  const device = clean(b.d, 64), slug = clean(b.slug, 80), body = clean(b.body, 1500);
  const stars = Math.round(Number(b.stars));
  if (!/^[\w-]{8,64}$/.test(device) || !BY_SLUG[slug]) return json({ error: "Unknown film." }, { status: 400 });
  if (!fromPhone(req)) return json({ error: "Public reviews can only be posted from a phone.", code: "desktop" }, { status: 403 });
  const who = await author(q, req, device);
  if ("error" in who) return json({ error: who.error, code: who.code }, { status: who.status });
  const reviewer = await getReviewer(q, who.who);
  const name = reviewer?.name ?? clean(b.name, 40);
  if (name.length < 2) return json({ error: "Add your name (at least 2 characters)." }, { status: 400 });
  if (!(stars >= 1 && stars <= 5)) return json({ error: "Pick a star rating." }, { status: 400 });
  if (body.length < 10) return json({ error: "Write at least a sentence (10 characters)." }, { status: 400 });
  if (/https?:\/\/|www\./i.test(body + name)) return json({ error: "Links aren’t allowed in reviews." }, { status: 400 });

  const ip = await ipHash(req);
  if (!reviewer) await q(`INSERT INTO reviewers (device, name) VALUES ($1, $2) ON CONFLICT (device) DO NOTHING`, [who.who, name]);
  const [lim] = await q(`SELECT count(*) FILTER (WHERE ip_hash = $1 AND updated > now() - interval '1 day')::int AS ip_day,
                               count(*) FILTER (WHERE author = $2 AND updated > now() - interval '1 hour')::int AS dev_hour
                        FROM reviews WHERE ip_hash = $1 OR author = $2`, [ip, who.who]);
  if (Number(lim.ip_day) >= 30 || Number(lim.dev_hour) >= 12) return json({ error: "Too many reviews in a short time. Try again later." }, { status: 429 });

  const [row] = await q(`INSERT INTO reviews (device, author, slug, name, stars, body, ip_hash) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (author, slug) DO UPDATE SET device = EXCLUDED.device, name = EXCLUDED.name, stars = EXCLUDED.stars, body = EXCLUDED.body, updated = now(), ip_hash = EXCLUDED.ip_hash
      RETURNING id::text AS id, name, stars, body, ts, updated, status`, [device, who.who, slug, name, stars, body, ip]);
  await q(`INSERT INTO picks (device, slug, pick, stars) VALUES ($1, $2, 'seen', $3)
           ON CONFLICT (device, slug) DO UPDATE SET pick = 'seen', stars = EXCLUDED.stars, updated = now()`, [device, slug, stars]);
  await saveTags(q, device, slug, extractTags(body), stars); // public reviews count in tag trends even with usage sharing off
  return json({ ok: true, review: row });
}

/** Keep your public review's stars in step when you change your rating elsewhere (My festival, the rating sheet). */
export async function PATCH(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const device = clean(b.d, 64), slug = clean(b.slug, 80);
  const stars = Math.round(Number(b.stars));
  if (!/^[\w-]{8,64}$/.test(device) || !BY_SLUG[slug] || !(stars >= 1 && stars <= 5)) return json({ error: "bad request" }, { status: 400 });
  const who = await author(q, req, device);
  if ("error" in who) return json({ error: who.error, code: who.code }, { status: who.status });
  await q(`UPDATE reviews SET stars = $3, updated = now() WHERE author = $1 AND slug = $2 AND stars <> $3`, [who.who, slug, stars]);
  return json({ ok: true });
}

/** Delete your own review. */
export async function DELETE(req: Request) {
  const q = await db().catch(() => null);
  if (!q) return json({ enabled: false }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const device = clean(b.d, 64), slug = clean(b.slug, 80);
  const who = await author(q, req, device);
  if ("error" in who) return json({ error: who.error, code: who.code }, { status: who.status });
  await q(`DELETE FROM reviews WHERE author = $1 AND slug = $2`, [who.who, slug]);
  return json({ ok: true });
}
