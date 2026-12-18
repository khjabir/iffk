import { checkAdmin } from "@/lib/server/admin";
import { db, json, RID_SQL } from "@/lib/server/db";
import { FILMS, BY_SLUG, SCHEDULE } from "@/lib/server/films";
import { TAG_INFO } from "@/lib/tags";

export const dynamic = "force-dynamic";
const TZ = "Asia/Kolkata";

export async function GET(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = (await db())!;
  const days = Math.max(1, Math.min(400, Number(new URL(req.url).searchParams.get("days")) || 30));
  const since = `now() - interval '${days} days'`;
  const prevSince = `now() - interval '${days * 2} days'`;
  const inCur = `ts > ${since}`, inPrev = `ts > ${prevSince} AND ts <= ${since}`;

  // Every query below is independent, so they all start now and run at the same time (one round trip to the
  // database instead of ~30 in a row); each is awaited where its result is used.
  const Q = [
    /* 0 */ q(`SELECT
      (SELECT count(*) FROM devices)::int AS devices,
      (SELECT count(*) FROM devices WHERE last_seen > ${since})::int AS active,
      (SELECT count(*) FROM devices WHERE last_seen > now() - interval '1 day')::int AS active_today,
      (SELECT count(*) FROM devices WHERE standalone)::int AS installed,
      (SELECT count(*) FROM events WHERE type = 'view' AND ts > ${since})::int AS views,
      (SELECT count(DISTINCT device) FROM events WHERE type = 'view' AND ts > ${since})::int AS viewers,
      (SELECT count(*) FROM events WHERE type = 'trailer' AND ts > ${since})::int AS trailers,
      (SELECT count(*) FROM picks WHERE pick IN ('must','maybe'))::int AS shortlisted,
      (SELECT count(*) FROM picks WHERE pick = 'skip')::int AS skipped,
      (SELECT count(stars) FROM picks)::int AS ratings,
      (SELECT avg(stars)::float FROM picks)::float AS avg_rating,
      (SELECT count(*) FROM reviews WHERE deleted_at IS NULL)::int AS reviews,
      (SELECT count(*) FROM reviews WHERE deleted_at IS NOT NULL)::int AS deleted_reviews,
      (SELECT count(*) FROM reviews WHERE edits > 0 AND deleted_at IS NULL)::int AS edited_reviews,
      (SELECT count(DISTINCT author) FROM reviews WHERE deleted_at IS NULL)::int AS reviewers,
      (SELECT count(*) FROM accounts)::int AS google_accounts,
      (SELECT count(DISTINCT device) FROM film_tags)::int AS taggers,
      (SELECT count(*) FROM reviews WHERE deleted_at IS NULL AND (status <> 'visible' OR reports > 0))::int AS flagged,
      (SELECT count(*) FROM reviews WHERE status = 'pending')::int AS pending,
      (SELECT count(*) FROM bans)::int AS bans,
      (SELECT count(*) FROM tastes)::int AS tastes,
      (SELECT count(*) FROM events WHERE type = 'search' AND ts > ${since})::int AS searches,
      (SELECT count(*) FROM events WHERE type = 'share' AND ts > ${since})::int AS shares,
      (SELECT count(*) FROM events WHERE type = 'offline')::int AS offline_saves`),
    /* 1 */ q(`SELECT to_char(date_trunc('day', ts AT TIME ZONE '${TZ}'), 'YYYY-MM-DD') AS day,
      count(*) FILTER (WHERE type = 'view')::int AS views, count(DISTINCT device)::int AS active
    FROM events WHERE ts > ${since} GROUP BY 1 ORDER BY 1`),
    /* 2 */ q(`SELECT extract(hour FROM ts AT TIME ZONE '${TZ}')::int AS h, count(*)::int AS views
    FROM events WHERE type = 'view' AND ts > ${since} GROUP BY 1 ORDER BY 1`),
    /* 3 */ q(`SELECT slug, count(*) FILTER (WHERE type = 'view')::int AS views, count(DISTINCT device) FILTER (WHERE type = 'view')::int AS viewers,
      count(*) FILTER (WHERE type = 'trailer')::int AS trailers, count(*) FILTER (WHERE type = 'share')::int AS shares,
      count(*) FILTER (WHERE type = 'view' AND ts > now() - interval '1 day')::int AS views_24h,
      count(*) FILTER (WHERE type = 'view' AND ts <= now() - interval '1 day' AND ts > now() - interval '2 days')::int AS views_prev24h
    FROM events WHERE slug IS NOT NULL AND ts > ${since} GROUP BY slug`),
    /* 4 */ q(`SELECT slug, count(*) FILTER (WHERE pick = 'must')::int AS must, count(*) FILTER (WHERE pick = 'maybe')::int AS maybe,
      count(*) FILTER (WHERE pick = 'seen')::int AS seen, count(*) FILTER (WHERE pick = 'skip')::int AS skip,
      count(stars)::int AS ratings, avg(stars)::float AS avg FROM picks GROUP BY slug`),
    /* 5 */ q(`SELECT slug, count(*) FILTER (WHERE status = 'visible')::int AS reviews FROM reviews GROUP BY slug`),
    /* 6 */ q(`SELECT lower(trim(val)) AS q, count(*)::int AS n, min(num)::int AS min_results
    FROM events WHERE type = 'search' AND ts > ${since} AND val IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 200`),
    /* 7 */ q(`SELECT val, count(*)::int AS n FROM events WHERE type = 'filter' AND ts > ${since} GROUP BY val ORDER BY n DESC LIMIT 30`),
    /* 8 */ q(`SELECT LEAST(5, GREATEST(1, round(stars)))::int AS stars, count(*)::int AS n FROM picks WHERE stars IS NOT NULL GROUP BY 1 ORDER BY 1`),
    /* 9 */ q(`SELECT data FROM tastes`),
    /* 10 */ q(`SELECT r.author, left(md5(r.author), 6) AS who, md5(r.author) AS who_full, coalesce(p.name, max(r.name)) AS name, coalesce(p.renamed, 0)::int AS renamed,
      r.author LIKE 'g:%' AS verified, max(a.email) AS email, (SELECT v FROM avatars WHERE author = r.author) AS photo, ${RID_SQL("r.author")} AS rid,
      count(*)::int AS reviews, avg(r.stars)::float AS avg, max(r.updated) AS last, count(*) FILTER (WHERE r.status <> 'visible')::int AS hidden
    FROM reviews r LEFT JOIN reviewers p ON p.device = r.author LEFT JOIN accounts a ON 'g:' || a.sub = r.author WHERE r.deleted_at IS NULL
    GROUP BY r.author, p.name, p.renamed ORDER BY reviews DESC, last DESC LIMIT 200`),
    /* 11 */ q(`SELECT DISTINCT author, device, ip_hash FROM reviews`),
    /* 12 */ q(`SELECT device, 'g:' || sub AS author FROM device_accounts`),
    /* 13 */ q(`SELECT slug, tags, stars FROM film_tags`),
    /* 14 */ q(`SELECT
      count(DISTINCT device) FILTER (WHERE ${inCur})::int AS active, count(DISTINCT device) FILTER (WHERE ${inPrev})::int AS active_prev,
      count(*) FILTER (WHERE type = 'view' AND ${inCur})::int AS views, count(*) FILTER (WHERE type = 'view' AND ${inPrev})::int AS views_prev,
      count(*) FILTER (WHERE type = 'trailer' AND ${inCur})::int AS trailers, count(*) FILTER (WHERE type = 'trailer' AND ${inPrev})::int AS trailers_prev,
      count(*) FILTER (WHERE type = 'pick' AND val IN ('must','maybe') AND ${inCur})::int AS picks, count(*) FILTER (WHERE type = 'pick' AND val IN ('must','maybe') AND ${inPrev})::int AS picks_prev,
      count(*) FILTER (WHERE type = 'rate' AND num > 0 AND ${inCur})::int AS rates, count(*) FILTER (WHERE type = 'rate' AND num > 0 AND ${inPrev})::int AS rates_prev
    FROM events WHERE ts > ${prevSince}`),
    /* 15 */ q(`SELECT count(*) FILTER (WHERE ${inCur})::int AS reviews, count(*) FILTER (WHERE ${inPrev})::int AS reviews_prev FROM reviews WHERE ts > ${prevSince} AND deleted_at IS NULL`),
    /* 16 */ q(`SELECT count(*) FILTER (WHERE first_seen > ${since})::int AS new, count(*) FILTER (WHERE first_seen > ${prevSince} AND first_seen <= ${since})::int AS new_prev FROM devices`),
    /* 17 */ q(`WITH d AS (
      SELECT to_char(date_trunc('day', e.ts AT TIME ZONE '${TZ}'), 'YYYY-MM-DD') AS day, e.device, e.type, e.val, e.num,
             date_trunc('day', dv.first_seen AT TIME ZONE '${TZ}') = date_trunc('day', e.ts AT TIME ZONE '${TZ}') AS is_new
      FROM events e LEFT JOIN devices dv ON dv.id = e.device WHERE e.ts > ${since})
    SELECT day, count(*) FILTER (WHERE type = 'view')::int AS views, count(*) FILTER (WHERE type = 'trailer')::int AS trailers,
      count(*) FILTER (WHERE type = 'pick' AND val IN ('must','maybe'))::int AS picks, count(*) FILTER (WHERE type = 'rate' AND num > 0)::int AS rates,
      count(DISTINCT device)::int AS active, count(DISTINCT device) FILTER (WHERE is_new)::int AS new
    FROM d GROUP BY day ORDER BY day`),
    /* 18 */ q(`SELECT to_char(date_trunc('day', ts AT TIME ZONE '${TZ}'), 'YYYY-MM-DD') AS day, count(*)::int AS reviews, count(DISTINCT author)::int AS reviewers
    FROM reviews WHERE ts > ${since} AND deleted_at IS NULL GROUP BY 1 ORDER BY 1`),
    /* 19 */ q(`SELECT extract(isodow FROM ts AT TIME ZONE '${TZ}')::int AS dow, extract(hour FROM ts AT TIME ZONE '${TZ}')::int AS h, count(*)::int AS n
    FROM events WHERE type = 'view' AND ts > ${since} GROUP BY 1, 2`),
    /* 20 */ q(`SELECT
      count(DISTINCT device) FILTER (WHERE type = 'view')::int AS opened,
      count(DISTINCT device) FILTER (WHERE type = 'trailer')::int AS trailer,
      count(DISTINCT device) FILTER (WHERE type = 'pick' AND val IN ('must','maybe'))::int AS shortlisted,
      count(DISTINCT device) FILTER (WHERE (type = 'pick' AND val = 'seen') OR (type = 'rate' AND num > 0))::int AS seen,
      count(DISTINCT device) FILTER (WHERE type = 'rate' AND num > 0)::int AS rated
    FROM events WHERE ts > ${since}`),
    /* 21 */ q(`SELECT count(DISTINCT device)::int AS reviewed FROM reviews WHERE ts > ${since} AND deleted_at IS NULL`),
    /* 22 */ q(`WITH v AS (
      SELECT device, slug, bool_or(type = 'trailer') AS t, bool_or(type = 'pick' AND val IN ('must','maybe')) AS s
      FROM events WHERE ts > ${since} AND slug IS NOT NULL AND type IN ('view','trailer','pick') GROUP BY device, slug HAVING bool_or(type = 'view'))
    SELECT count(*) FILTER (WHERE t)::int AS with_n, count(*) FILTER (WHERE t AND s)::int AS with_s,
           count(*) FILTER (WHERE NOT t)::int AS without_n, count(*) FILTER (WHERE NOT t AND s)::int AS without_s FROM v`),
    /* 23 */ q(`SELECT device, count(DISTINCT date_trunc('day', ts AT TIME ZONE '${TZ}'))::int AS days, count(*) FILTER (WHERE type = 'view')::int AS views
    FROM events WHERE ts > ${since} GROUP BY device`),
    /* 24 */ q(`SELECT slug, count(stars)::int AS n, avg(stars)::float AS avg, stddev_pop(stars)::float AS sd,
      count(*) FILTER (WHERE stars >= 4)::int AS loved, count(*) FILTER (WHERE stars <= 2)::int AS disliked
    FROM picks WHERE stars IS NOT NULL GROUP BY slug
    HAVING count(stars) >= 3 AND count(*) FILTER (WHERE stars >= 4) > 0 AND count(*) FILTER (WHERE stars <= 2) > 0 ORDER BY sd DESC LIMIT 10`),
    /* 25 */ q(`SELECT device, slug FROM picks WHERE pick IN ('must','maybe')`),
    /* 26 */ q(`SELECT count(*)::int AS n, avg(length(body))::float AS avg_len, count(*) FILTER (WHERE body ~ '#[A-Za-z]')::int AS with_tags,
      count(*) FILTER (WHERE edits > 0)::int AS edited FROM reviews WHERE ts > ${since} AND deleted_at IS NULL`),
    /* 27 */ q(`SELECT count(DISTINCT device) FILTER (WHERE type = 'install')::int AS installs, count(DISTINCT device) FILTER (WHERE type = 'offline')::int AS offline,
      count(DISTINCT device) FILTER (WHERE type = 'share')::int AS sharers, count(DISTINCT device) FILTER (WHERE type = 'search')::int AS searchers,
      count(DISTINCT device) FILTER (WHERE type = 'taste')::int AS tasters FROM events WHERE ts > ${since}`),
    // review sharing (components/sharereview.tsx): val is who:action:shape:style:photo, num the review id
    /* 28 */ q(`SELECT split_part(val, ':', 1) AS who, split_part(val, ':', 2) AS action, split_part(val, ':', 3) AS shape, split_part(val, ':', 4) AS style,
      split_part(val, ':', 5) AS photo, count(*)::int AS n, count(DISTINCT device)::int AS people
    FROM events WHERE type = 'rshare' AND ts > ${since} GROUP BY 1, 2, 3, 4, 5`),
    /* 29 */ q(`WITH s AS (
        SELECT num::bigint AS id, count(*) FILTER (WHERE split_part(val, ':', 2) IN ('share', 'save', 'save-fallback', 'link', 'text'))::int AS shares,
          count(DISTINCT device) FILTER (WHERE split_part(val, ':', 2) IN ('share', 'save', 'save-fallback', 'link', 'text'))::int AS sharers,
          bool_or(split_part(val, ':', 1) = 'own') AS by_author
        FROM events WHERE type = 'rshare' AND ts > ${since} AND num IS NOT NULL GROUP BY 1),
      o AS (SELECT val AS id, count(*)::int AS opens, count(DISTINCT device)::int AS openers FROM events WHERE type = 'shareopen' AND ts > ${since} GROUP BY 1)
      SELECT r.id::text AS id, r.slug, r.name, r.stars, left(r.body, 160) AS body, r.likes, coalesce(s.shares, 0) AS shares, coalesce(s.sharers, 0) AS sharers,
        coalesce(s.by_author, false) AS by_author, coalesce(o.opens, 0) AS opens, coalesce(o.openers, 0) AS openers
      FROM reviews r LEFT JOIN s ON s.id = r.id LEFT JOIN o ON o.id = r.id::text
      WHERE (s.shares > 0 OR o.opens > 0) AND r.deleted_at IS NULL ORDER BY coalesce(s.shares, 0) + coalesce(o.openers, 0) DESC LIMIT 12`),
    // people who arrived through a shared review link, and how many were new to the app
    /* 30 */ q(`SELECT count(*)::int AS opens, count(DISTINCT e.device)::int AS people,
      count(DISTINCT e.device) FILTER (WHERE d.first_seen >= e.ts - interval '10 minutes')::int AS new_people
    FROM events e LEFT JOIN devices d ON d.id = e.device WHERE e.type = 'shareopen' AND e.ts > ${since}`),
    // connection trouble while moving between pages (components/netstatus.tsx), by kind and by hour of day
    /* 31 */ q(`SELECT val, count(*)::int AS n, count(DISTINCT device)::int AS people, avg(num)::float AS secs
    FROM events WHERE type = 'net' AND ts > ${since} GROUP BY val`),
    /* 32 */ q(`SELECT extract(hour FROM ts AT TIME ZONE '${TZ}')::int AS h, count(*)::int AS n
    FROM events WHERE type = 'net' AND val IN ('slow', 'stuck', 'offline') AND ts > ${since} GROUP BY 1 ORDER BY 1`),
    // offline saves (where from), install prompts, seat reservations and missed screenings, sort orders
    // (where people saw a film: an IFFK screening's id counts as "iffk", so it stays one row)
    /* 33 */ q(`SELECT type, CASE WHEN type = 'watched' AND val NOT IN ('elsewhere', 'none') THEN 'iffk' ELSE coalesce(val, '') END AS val,
      count(*)::int AS n, count(DISTINCT device)::int AS people
    FROM events WHERE type IN ('offline', 'install', 'sort', 'trust', 'untrust', 'homecard', 'invite', 'watched', 'note', 'export') AND ts > ${since} GROUP BY 1, 2`),
    /* 34 */ q(`SELECT count(DISTINCT device) FILTER (WHERE type = 'reserve' AND val <> 'none')::int AS reservers,
      count(*) FILTER (WHERE type = 'reserve' AND val <> 'none')::int AS reserved,
      count(DISTINCT device) FILTER (WHERE type = 'missed')::int AS missers, count(*) FILTER (WHERE type = 'missed')::int AS missed,
      count(DISTINCT device) FILTER (WHERE type = 'plan' AND val <> 'none')::int AS planners
    FROM events WHERE type IN ('reserve', 'missed', 'plan') AND ts > ${since}`),
    // review likes
    /* 35 */ q(`SELECT (SELECT count(*) FROM review_likes WHERE ts > ${since})::int AS likes, (SELECT count(DISTINCT liker) FROM review_likes WHERE ts > ${since})::int AS likers`),
    /* 36 */ q(`SELECT id::text AS id, slug, name, stars, left(body, 160) AS body, likes FROM reviews
    WHERE deleted_at IS NULL AND status = 'visible' AND likes > 0 ORDER BY likes DESC, ts DESC LIMIT 10`),
    // the festival recap picture (components/recap.tsx): val is action:shape:style, num the films in it
    /* 37 */ q(`SELECT count(DISTINCT device) FILTER (WHERE split_part(val, ':', 1) = 'open')::int AS openers,
      count(DISTINCT device) FILTER (WHERE split_part(val, ':', 1) IN ('share', 'save', 'save-fallback'))::int AS sharers,
      count(*) FILTER (WHERE split_part(val, ':', 1) IN ('share', 'save', 'save-fallback'))::int AS shares,
      avg(num) FILTER (WHERE split_part(val, ':', 1) IN ('share', 'save', 'save-fallback'))::float AS films
    FROM events WHERE type = 'recap' AND ts > ${since}`),
    // which "Share your IFFK" pictures get shared: festival, ratings, film, shortlist, plan
    /* 38 */ q(`SELECT coalesce(nullif(split_part(val, ':', 4), ''), 'festival') AS label, count(*)::int AS n, count(DISTINCT device)::int AS people
    FROM events WHERE type = 'recap' AND ts > ${since} AND split_part(val, ':', 1) IN ('share', 'save', 'save-fallback') GROUP BY 1 ORDER BY n DESC`),
  ];
  for (const p of Q) p.catch(() => {}); // a failure is reported where it's awaited, not as an unhandled rejection

  const [ov] = await Q[0];

  const daily = await Q[1];
  const hourly = await Q[2];

  const ev = await Q[3];
  const pk = await Q[4];
  const rv = await Q[5];
  const by = <T extends Record<string, unknown>>(rows: T[]) => new Map(rows.map((r) => [r.slug as string, r]));
  const E = by(ev), P = by(pk), R = by(rv);

  const films = FILMS.map((f) => {
    const e = E.get(f.s) || {}, p = P.get(f.s) || {}, r = R.get(f.s) || {};
    const n = (x: unknown) => (typeof x === "number" ? x : 0);
    const viewers = n(e.viewers), shortlist = n(p.must) + n(p.maybe);
    // buzz: reach + intent + enthusiasm, on a 0–100 scale relative to the busiest film
    const buzzRaw = viewers + 3 * n(p.must) + 1.5 * n(p.maybe) + 2 * n(e.trailers) + 4 * n(r.reviews) + (p.avg ? (n(p.avg) - 3) * n(p.ratings) * 2 : 0) - 2 * n(p.skip);
    return {
      slug: f.s, title: f.t, section: f.sec, group: f.grp, year: f.y, languages: f.l, countries: f.c, genres: f.g, critics: f.sc,
      views: n(e.views), viewers, trailers: n(e.trailers), shares: n(e.shares), views24: n(e.views_24h), viewsPrev24: n(e.views_prev24h),
      must: n(p.must), maybe: n(p.maybe), seen: n(p.seen), skip: n(p.skip), ratings: n(p.ratings), avg: p.avg ?? null, reviews: n(r.reviews),
      shortlistRate: viewers ? shortlist / viewers : null, trailerRate: viewers ? n(e.trailers) / viewers : null, buzzRaw,
    };
  });
  const maxBuzz = Math.max(1, ...films.map((f) => f.buzzRaw));
  for (const f of films) (f as Record<string, unknown>).buzz = Math.round((Math.max(0, f.buzzRaw) / maxBuzz) * 100);

  // interest by facet: sum of views and shortlists per value
  const facet = (key: "section" | "languages" | "countries" | "genres" | "group") => {
    const m = new Map<string, { value: string; views: number; shortlist: number; films: number }>();
    for (const f of films) {
      const vals = Array.isArray(f[key]) ? (f[key] as string[]) : [f[key] as string];
      for (const v of vals) {
        const o = m.get(v) ?? { value: v, views: 0, shortlist: 0, films: 0 };
        o.views += f.views; o.shortlist += f.must + f.maybe; o.films++;
        m.set(v, o);
      }
    }
    return [...m.values()].filter((x) => x.views || x.shortlist).sort((a, b) => b.views - a.views).slice(0, 25);
  };

  const searches = await Q[6];
  const filters = await Q[7];
  // nearest whole star (3.75 counts as 4), so the chart keeps five bars with quarter-step ratings
  const dist = await Q[8];
  const tastes = await Q[9];
  const taste: Record<string, Record<string, { love: number; avoid: number }>> = {};
  const prefs: Record<string, Record<string, number>> = { era: {}, maxRuntime: {}, ratings: {}, warnings: {} };
  for (const { data } of tastes) {
    const t = (typeof data === "string" ? JSON.parse(data) : data) as { love?: Record<string, string[]>; avoid?: Record<string, string[]>; era?: string; maxRuntime?: number | null; ratings?: number; warnings?: string[] };
    for (const kind of ["love", "avoid"] as const)
      for (const [dim, vals] of Object.entries(t[kind] ?? {}))
        for (const v of vals ?? []) {
          taste[dim] ??= {};
          taste[dim][v] ??= { love: 0, avoid: 0 };
          taste[dim][v][kind]++;
        }
    const inc = (k: string, v: unknown) => { const key = String(v ?? "any"); prefs[k][key] = (prefs[k][key] ?? 0) + 1; };
    inc("era", t.era ?? "both"); inc("maxRuntime", t.maxRuntime ?? "any"); inc("ratings", t.ratings ?? 1);
    for (const w of t.warnings ?? []) inc("warnings", w);
  }
  const tasteTop = Object.fromEntries(Object.entries(taste).map(([dim, m]) => [dim,
    Object.entries(m).map(([value, c]) => ({ value, ...c })).sort((a, b) => b.love + b.avoid - (a.love + a.avoid)).slice(0, 15)]));

  // audience vs critics: films with enough audience ratings
  const compare = films.filter((f) => f.ratings >= 3 && f.critics != null)
    .map((f) => ({ slug: f.slug, title: f.title, audience: Math.round((f.avg as number) * 2 * 10) / 10, critics: f.critics, ratings: f.ratings, gap: Math.round(((f.avg as number) * 2 - (f.critics as number)) * 10) / 10 }))
    .sort((a, b) => b.gap - a.gap);

  // reviewers: one name per device, so the same person's reviews are grouped even if two people share a name
  const reviewersRaw = await Q[10];
  // fake-account signals: other reviewers who posted from the same phone, or from the same network,
  // or other Google accounts that signed in on the same phone. Shared Wi-Fi is normal at a festival, so these are flags, not proof.
  const links = await Q[11];
  const devAcc = await Q[12];
  const byDev = new Map<string, Set<string>>(), byNet = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: unknown, a: unknown) => { if (!k) return; const s = m.get(String(k)) ?? new Set<string>(); s.add(String(a)); m.set(String(k), s); };
  for (const l of links) { add(byDev, l.device, l.author); add(byNet, l.ip_hash, l.author); }
  for (const d of devAcc) add(byDev, d.device, d.author);
  const mine = new Map<string, { devs: Set<string>; nets: Set<string> }>();
  for (const l of links) {
    const m = mine.get(String(l.author)) ?? { devs: new Set(), nets: new Set() };
    if (l.device) m.devs.add(String(l.device));
    if (l.ip_hash) m.nets.add(String(l.ip_hash));
    mine.set(String(l.author), m);
  }
  for (const d of devAcc) { const m = mine.get(String(d.author)); if (m) m.devs.add(String(d.device)); }
  const others = (a: string, keys: Set<string>, m: Map<string, Set<string>>) => { const s = new Set<string>(); for (const k of keys) for (const x of m.get(k) ?? []) if (x !== a) s.add(x); return s.size; };
  const reviewers = reviewersRaw.map(({ author, ...r }) => {
    const m = mine.get(String(author)) ?? { devs: new Set<string>(), nets: new Set<string>() };
    return { ...r, samePhone: others(String(author), m.devs, byDev), sameNetwork: others(String(author), m.nets, byNet) };
  });

  // hashtags: one vote per person per film
  const tagRows = await Q[13];
  const tagAll = new Map<string, { tag: string; tone: string; n: number; stars: number; rated: number; films: Set<string> }>();
  const tagFilm = new Map<string, Map<string, number>>();
  for (const r of tagRows) {
    for (const t of String(r.tags).split(",")) {
      const info = TAG_INFO[t.toLowerCase()];
      if (!info) continue;
      const o = tagAll.get(info.tag) ?? { tag: info.tag, tone: info.tone, n: 0, stars: 0, rated: 0, films: new Set<string>() };
      o.n++; o.films.add(r.slug as string);
      if (r.stars) { o.stars += Number(r.stars); o.rated++; }
      tagAll.set(info.tag, o);
      const fm = tagFilm.get(r.slug as string) ?? new Map<string, number>();
      fm.set(info.tag, (fm.get(info.tag) ?? 0) + 1);
      tagFilm.set(r.slug as string, fm);
    }
  }
  const tags = {
    top: [...tagAll.values()].map((t) => ({ tag: t.tag, tone: t.tone, n: t.n, films: t.films.size, avgStars: t.rated ? t.stars / t.rated : null })).sort((a, b) => b.n - a.n),
    films: [...tagFilm].map(([slug, m]) => {
      const list = [...m].map(([tag, n]) => ({ tag, n, tone: TAG_INFO[tag.toLowerCase()].tone })).sort((a, b) => b.n - a.n);
      const by = (tone: string) => list.filter((x) => x.tone === tone).reduce((a, x) => a + x.n, 0);
      return { slug, title: BY_SLUG[slug]?.t ?? slug, total: list.reduce((a, x) => a + x.n, 0), positive: by("positive"), mixed: by("mixed"), negative: by("negative"), top: list.slice(0, 5) };
    }).sort((a, b) => b.total - a.total).slice(0, 40),
  };
  const filmTagCount = new Map(tags.films.map((f) => [f.slug, f.top.map((t) => `#${t.tag}`).join(" ")]));
  for (const f of films) (f as Record<string, unknown>).tags = filmTagCount.get(f.slug) ?? "";

  /* ---------- deeper insights ---------- */
  // this period vs the one before it, for the headline tiles
  const [cmp] = await Q[14];
  const [rvCmp] = await Q[15];
  const [newCmp] = await Q[16];

  // per day: views, trailers, shortlist picks, ratings, active people split into new and returning, reviews
  const daily2 = await Q[17];
  const reviewDaily = await Q[18];

  // weekday (1 = Monday) × hour, India time
  const heat = await Q[19];

  // the journey from opening a film to reviewing it (people, this period)
  const [fun] = await Q[20];
  const [funRv] = await Q[21];

  // does watching the trailer make people shortlist the film? (per person and film opened this period)
  const [tr] = await Q[22];

  // engagement: how many days people come back, how many films they open
  const engage = await Q[23];
  const buckets = [["1 film", 1, 1], ["2–5", 2, 5], ["6–15", 6, 15], ["16–40", 16, 40], ["41+", 41, 1e9]] as const;
  const engagement = {
    people: engage.length,
    returning: engage.filter((e) => Number(e.days) >= 2).length,
    avgDays: engage.length ? engage.reduce((a, e) => a + Number(e.days), 0) / engage.length : 0,
    avgFilms: engage.length ? engage.reduce((a, e) => a + Number(e.views), 0) / engage.length : 0,
    depth: buckets.map(([label, lo, hi]) => ({ label, n: engage.filter((e) => Number(e.views) >= lo && Number(e.views) <= hi).length })),
  };

  // how divided the audience is about a film: only films that someone loved (4–5★) and someone else disliked (1–2★)
  const spread = await Q[24];
  const polarizing = spread.map((r) => ({ slug: r.slug, title: BY_SLUG[r.slug as string]?.t ?? r.slug, n: r.n, avg: r.avg, sd: r.sd, loved: r.loved, disliked: r.disliked }));

  // hidden gems: rated highly (by the app audience, or by critics online) but opened by few people
  const viewMedian = (() => { const v = films.map((f) => f.viewers).filter((x) => x > 0).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; })();
  const gems = films.filter((f) => f.viewers <= viewMedian && (((f.avg as number) ?? 0) >= 4 && f.ratings >= 2 || (f.critics ?? 0) >= 7.2))
    .map((f) => ({ slug: f.slug, title: f.title, section: f.section, viewers: f.viewers, audience: f.ratings >= 2 ? f.avg : null, ratings: f.ratings, critics: f.critics }))
    .sort((a, b) => ((b.audience as number ?? 0) * 2 || (b.critics ?? 0)) - ((a.audience as number ?? 0) * 2 || (a.critics ?? 0))).slice(0, 10);

  // demand vs screenings: shortlists per listed screening (once the schedule is out), otherwise just the most wanted films
  const screenings = new Map<string, number>();
  if (SCHEDULE.published) for (const x of SCHEDULE.screenings) screenings.set(x.slug, (screenings.get(x.slug) ?? 0) + 1);
  const demand = films.filter((f) => f.must + f.maybe > 0).map((f) => {
    const n = screenings.get(f.slug) ?? 0;
    return { slug: f.slug, title: f.title, must: f.must, maybe: f.maybe, seen: f.seen, screenings: n, perScreening: n ? (f.must + f.maybe) / n : null };
  }).sort((a, b) => (b.perScreening ?? b.must + b.maybe) - (a.perScreening ?? a.must + a.maybe)).slice(0, 12);

  // films people shortlist together (lift > 1 means more often than chance)
  const lists = new Map<string, string[]>();
  for (const r of await Q[25]) {
    const l = lists.get(r.device as string) ?? [];
    if (l.length < 60) l.push(r.slug as string);
    lists.set(r.device as string, l);
  }
  const single = new Map<string, number>(), pair = new Map<string, number>();
  for (const l of lists.values()) {
    const u = [...new Set(l)].sort();
    for (const a of u) single.set(a, (single.get(a) ?? 0) + 1);
    for (let i = 0; i < u.length; i++) for (let j = i + 1; j < u.length; j++) { const k = `${u[i]}|${u[j]}`; pair.set(k, (pair.get(k) ?? 0) + 1); }
  }
  const listers = lists.size;
  const together = [...pair].filter(([, n]) => n >= 2).map(([k, n]) => {
    const [a, b] = k.split("|");
    return { a, b, aTitle: BY_SLUG[a]?.t ?? a, bTitle: BY_SLUG[b]?.t ?? b, n, lift: listers ? (n * listers) / ((single.get(a) ?? 1) * (single.get(b) ?? 1)) : 0 };
  }).sort((x, y) => y.n - x.n || y.lift - x.lift).slice(0, 10);

  // audience vs critics for every film with 2+ app ratings and an online score (for the scatter plot)
  const scatter = films.filter((f) => f.ratings >= 2 && f.critics != null).map((f) => ({ slug: f.slug, title: f.title, audience: Math.round((f.avg as number) * 2 * 10) / 10, critics: f.critics, ratings: f.ratings }));

  // reviews: length and turnaround
  const [rvStats] = await Q[26];

  // what people do in the app (installs, offline saves, sharing)
  const [use] = await Q[27];

  // review sharing: how people share reviews, which reviews travel, and who comes in through them
  const rs = await Q[28];
  const sum = (rows: Record<string, unknown>[], pick: (r: Record<string, unknown>) => boolean) => rows.filter(pick).reduce((a, r) => a + Number(r.n), 0);
  const byKey = (key: string, pick: (r: Record<string, unknown>) => boolean = () => true) => {
    const m = new Map<string, number>();
    for (const r of rs.filter(pick)) m.set(String(r[key] || "unknown"), (m.get(String(r[key] || "unknown")) ?? 0) + Number(r.n));
    return [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  };
  const out = (r: Record<string, unknown>) => ["share", "save", "save-fallback", "link", "text"].includes(String(r.action));
  const [rsPeople] = await q(`SELECT count(DISTINCT device) FILTER (WHERE split_part(val, ':', 2) IN ('share', 'save', 'save-fallback', 'link', 'text'))::int AS sharers,
      count(DISTINCT device) FILTER (WHERE split_part(val, ':', 2) = 'open')::int AS openers FROM events WHERE type = 'rshare' AND ts > ${since}`);
  const [arrivals] = await Q[30];
  const reviewShares = {
    opened: sum(rs, (r) => r.action === "open"), shared: sum(rs, out), cancelled: sum(rs, (r) => r.action === "cancel"),
    sharers: Number(rsPeople?.sharers ?? 0), openers: Number(rsPeople?.openers ?? 0),
    own: sum(rs, (r) => out(r) && r.who === "own"), other: sum(rs, (r) => out(r) && r.who === "other"),
    actions: byKey("action", out), shapes: byKey("shape", out), styles: byKey("style", out), photo: byKey("photo", out),
    top: await Q[29], arrivals: arrivals ?? { opens: 0, people: 0, new_people: 0 },
  };
  const misc = await Q[33];
  const pickMisc = (type: string) => misc.filter((r) => r.type === type).map((r) => ({ label: String(r.val || "unknown"), n: Number(r.n), people: Number(r.people) })).sort((a, b) => b.n - a.n);
  const [plans] = await Q[34];
  const [likes] = await Q[35];
  const extra = {
    net: { kinds: await Q[31], hourly: await Q[32] },
    offlineSaves: pickMisc("offline"), installs: pickMisc("install"), sorts: pickMisc("sort"),
    trust: { added: pickMisc("trust").reduce((a, r) => a + r.n, 0), removed: pickMisc("untrust").reduce((a, r) => a + r.n, 0), people: pickMisc("trust").reduce((a, r) => a + r.people, 0) },
    plans: plans ?? {}, likes: { ...(likes ?? {}), top: await Q[36] },
    homecards: pickMisc("homecard"), invite: pickMisc("invite"), watched: pickMisc("watched"), note: pickMisc("note"), export: pickMisc("export"), recap: (await Q[37])[0] ?? {}, recapKinds: await Q[38],
  };

  return json({
    reviewers, tags,
    compare: { ...cmp, ...rvCmp, ...newCmp }, daily2, reviewDaily, heat, funnel: { ...fun, ...funRv }, trailerEffect: tr, engagement, polarizing, gems, demand,
    scheduleKnown: SCHEDULE.published, together, scatter, reviewStats: rvStats, usage: use, reviewShares, extra,
    generated: new Date().toISOString(), days, overview: ov, daily, hourly, films,
    facets: { section: facet("section"), language: facet("languages"), country: facet("countries"), genre: facet("genres") },
    searches: { top: searches.slice(0, 30), zero: searches.filter((s) => s.min_results === 0).slice(0, 30) },
    filters, ratingDist: dist, taste: tasteTop, prefs, critics: compare,
    knownFilms: Object.keys(BY_SLUG).length,
  });
}
