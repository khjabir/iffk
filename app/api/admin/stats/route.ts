import { checkAdmin } from "@/lib/server/admin";
import { db, json } from "@/lib/server/db";
import { FILMS, BY_SLUG } from "@/lib/server/films";
import { TAG_INFO } from "@/lib/tags";

export const dynamic = "force-dynamic";
const TZ = "Asia/Kolkata";

export async function GET(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = (await db())!;
  const days = Math.max(1, Math.min(400, Number(new URL(req.url).searchParams.get("days")) || 30));
  const since = `now() - interval '${days} days'`;

  const [ov] = await q(`SELECT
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
      (SELECT count(*) FROM reviews)::int AS reviews,
      (SELECT count(DISTINCT author) FROM reviews)::int AS reviewers,
      (SELECT count(*) FROM accounts)::int AS google_accounts,
      (SELECT count(DISTINCT device) FROM film_tags)::int AS taggers,
      (SELECT count(*) FROM reviews WHERE status <> 'visible' OR reports > 0)::int AS flagged,
      (SELECT count(*) FROM reviews WHERE status = 'pending')::int AS pending,
      (SELECT count(*) FROM bans)::int AS bans,
      (SELECT count(*) FROM tastes)::int AS tastes,
      (SELECT count(*) FROM events WHERE type = 'search' AND ts > ${since})::int AS searches,
      (SELECT count(*) FROM events WHERE type = 'share' AND ts > ${since})::int AS shares,
      (SELECT count(*) FROM events WHERE type = 'offline')::int AS offline_saves`);

  const daily = await q(`SELECT to_char(date_trunc('day', ts AT TIME ZONE '${TZ}'), 'YYYY-MM-DD') AS day,
      count(*) FILTER (WHERE type = 'view')::int AS views, count(DISTINCT device)::int AS active
    FROM events WHERE ts > ${since} GROUP BY 1 ORDER BY 1`);
  const hourly = await q(`SELECT extract(hour FROM ts AT TIME ZONE '${TZ}')::int AS h, count(*)::int AS views
    FROM events WHERE type = 'view' AND ts > ${since} GROUP BY 1 ORDER BY 1`);

  const ev = await q(`SELECT slug, count(*) FILTER (WHERE type = 'view')::int AS views, count(DISTINCT device) FILTER (WHERE type = 'view')::int AS viewers,
      count(*) FILTER (WHERE type = 'trailer')::int AS trailers, count(*) FILTER (WHERE type = 'share')::int AS shares,
      count(*) FILTER (WHERE type = 'view' AND ts > now() - interval '1 day')::int AS views_24h,
      count(*) FILTER (WHERE type = 'view' AND ts <= now() - interval '1 day' AND ts > now() - interval '2 days')::int AS views_prev24h
    FROM events WHERE slug IS NOT NULL AND ts > ${since} GROUP BY slug`);
  const pk = await q(`SELECT slug, count(*) FILTER (WHERE pick = 'must')::int AS must, count(*) FILTER (WHERE pick = 'maybe')::int AS maybe,
      count(*) FILTER (WHERE pick = 'seen')::int AS seen, count(*) FILTER (WHERE pick = 'skip')::int AS skip,
      count(stars)::int AS ratings, avg(stars)::float AS avg FROM picks GROUP BY slug`);
  const rv = await q(`SELECT slug, count(*) FILTER (WHERE status = 'visible')::int AS reviews FROM reviews GROUP BY slug`);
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

  const searches = await q(`SELECT lower(trim(val)) AS q, count(*)::int AS n, min(num)::int AS min_results
    FROM events WHERE type = 'search' AND ts > ${since} AND val IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 200`);
  const filters = await q(`SELECT val, count(*)::int AS n FROM events WHERE type = 'filter' AND ts > ${since} GROUP BY val ORDER BY n DESC LIMIT 30`);
  const dist = await q(`SELECT stars, count(*)::int AS n FROM picks WHERE stars IS NOT NULL GROUP BY stars ORDER BY stars`);
  const tastes = await q(`SELECT data FROM tastes`);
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
  const reviewersRaw = await q(`SELECT r.author, left(md5(r.author), 6) AS who, md5(r.author) AS who_full, coalesce(p.name, max(r.name)) AS name, coalesce(p.renamed, 0)::int AS renamed,
      r.author LIKE 'g:%' AS verified, max(a.email) AS email,
      count(*)::int AS reviews, avg(r.stars)::float AS avg, max(r.updated) AS last, count(*) FILTER (WHERE r.status <> 'visible')::int AS hidden
    FROM reviews r LEFT JOIN reviewers p ON p.device = r.author LEFT JOIN accounts a ON 'g:' || a.sub = r.author
    GROUP BY r.author, p.name, p.renamed ORDER BY reviews DESC, last DESC LIMIT 200`);
  // fake-account signals: other reviewers who posted from the same phone, or from the same network,
  // or other Google accounts that signed in on the same phone. Shared Wi-Fi is normal at a festival, so these are flags, not proof.
  const links = await q(`SELECT DISTINCT author, device, ip_hash FROM reviews`);
  const devAcc = await q(`SELECT device, 'g:' || sub AS author FROM device_accounts`);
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
  const tagRows = await q(`SELECT slug, tags, stars FROM film_tags`);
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

  return json({
    reviewers, tags,
    generated: new Date().toISOString(), days, overview: ov, daily, hourly, films,
    facets: { section: facet("section"), language: facet("languages"), country: facet("countries"), genre: facet("genres") },
    searches: { top: searches.slice(0, 30), zero: searches.filter((s) => s.min_results === 0).slice(0, 30) },
    filters, ratingDist: dist, taste: tasteTop, prefs, compare,
    knownFilms: Object.keys(BY_SLUG).length,
  });
}
