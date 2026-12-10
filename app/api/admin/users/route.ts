import { checkAdmin } from "@/lib/server/admin";
import { db, json, type Q } from "@/lib/server/db";
import { BY_SLUG } from "@/lib/server/films";

export const dynamic = "force-dynamic";
const TZ = "Asia/Kolkata";

/**
 * People analysis for the insights page.
 *
 * A "person" is a phone or browser (its random device id), except that every device that signed in with the
 * same Google account counts as one person. That fixes the main way one person shows up twice (phone + laptop).
 *
 * Usage stays anonymous, as the app promises: people are shown only by a short code made from that key,
 * never by name or email, and the timeline never includes what anyone typed except search words.
 */
type Taste = { love?: Record<string, string[]>; avoid?: Record<string, string[]>; era?: string; maxRuntime?: number | null; warnings?: string[] };

const PERSON = `WITH da AS (SELECT DISTINCT ON (device) device, sub FROM device_accounts ORDER BY device, first),
  dv AS (SELECT d.id AS device, CASE WHEN da.sub IS NOT NULL THEN 'g:' || da.sub ELSE 'd:' || d.id END AS person,
            da.sub IS NOT NULL AS signed, d.first_seen, d.last_seen, d.standalone
         FROM devices d LEFT JOIN da ON da.device = d.id)`;

const tasteInfo = (raw: unknown) => {
  if (!raw) return null;
  const t = (typeof raw === "string" ? JSON.parse(raw) : raw) as Taste;
  const loves = Object.entries(t.love ?? {}).flatMap(([dim, v]) => (v ?? []).map((x) => ({ dim, v: x })));
  const avoids = Object.entries(t.avoid ?? {}).flatMap(([dim, v]) => (v ?? []).map((x) => ({ dim, v: x })));
  const set = loves.length + avoids.length > 0 || (t.era && t.era !== "both") || !!t.maxRuntime || !!t.warnings?.length;
  return { set: !!set, loves, avoids, era: t.era ?? "both", maxRuntime: t.maxRuntime ?? null, warnings: t.warnings ?? [] };
};

export async function GET(req: Request) {
  if (!(await checkAdmin(req))) return json({ error: "unauthorised" }, { status: 401 });
  const q = (await db())!;
  const url = new URL(req.url);
  const days = Math.max(1, Math.min(400, Number(url.searchParams.get("days")) || 30));
  const since = `now() - interval '${days} days'`;
  const one = url.searchParams.get("person");
  if (one) return detail(q, one);

  const rows = await q(`${PERSON},
    ppl AS (SELECT person, bool_or(signed) AS signed, count(*)::int AS devices, min(first_seen) AS first_seen, max(last_seen) AS last_seen,
              bool_or(standalone) AS installed FROM dv GROUP BY person),
    ev AS (SELECT dv.person,
              count(*) FILTER (WHERE e.type = 'view' AND e.ts > ${since})::int AS views,
              count(DISTINCT e.slug) FILTER (WHERE e.type = 'view' AND e.ts > ${since})::int AS films,
              count(DISTINCT e.slug) FILTER (WHERE e.type = 'view')::int AS films_all,
              count(*) FILTER (WHERE e.type = 'trailer' AND e.ts > ${since})::int AS trailers,
              count(*) FILTER (WHERE e.type = 'search' AND e.ts > ${since})::int AS searches,
              count(*) FILTER (WHERE e.type = 'share' AND e.ts > ${since})::int AS shares,
              count(DISTINCT date_trunc('day', e.ts AT TIME ZONE '${TZ}')) FILTER (WHERE e.ts > ${since})::int AS days,
              count(DISTINCT date_trunc('day', e.ts AT TIME ZONE '${TZ}'))::int AS days_all,
              max(e.ts) FILTER (WHERE e.ts > ${since}) AS last_ev
           FROM events e JOIN dv ON dv.device = e.device GROUP BY dv.person),
    pk AS (SELECT dv.person,
              count(DISTINCT p.slug) FILTER (WHERE p.pick = 'must')::int AS must,
              count(DISTINCT p.slug) FILTER (WHERE p.pick = 'maybe')::int AS maybe,
              count(DISTINCT p.slug) FILTER (WHERE p.pick = 'seen')::int AS seen,
              count(DISTINCT p.slug) FILTER (WHERE p.pick = 'skip')::int AS skip,
              count(DISTINCT p.slug) FILTER (WHERE p.stars IS NOT NULL)::int AS rated
           FROM picks p JOIN dv ON dv.device = p.device GROUP BY dv.person),
    tz AS (SELECT dv.person, (array_agg(t.data ORDER BY t.updated DESC))[1] AS taste FROM tastes t JOIN dv ON dv.device = t.device GROUP BY dv.person),
    rv AS (SELECT CASE WHEN author LIKE 'g:%' THEN author ELSE 'd:' || author END AS person, count(*)::int AS reviews
           FROM reviews WHERE deleted_at IS NULL GROUP BY 1)
    SELECT left(md5(ppl.person), 10) AS id, ppl.signed, ppl.devices, ppl.first_seen, ppl.last_seen, ppl.installed,
      coalesce(ev.views, 0) AS views, coalesce(ev.films, 0) AS films, coalesce(ev.films_all, 0) AS films_all, coalesce(ev.trailers, 0) AS trailers,
      coalesce(ev.searches, 0) AS searches, coalesce(ev.shares, 0) AS shares, coalesce(ev.days, 0) AS days, coalesce(ev.days_all, 0) AS days_all, ev.last_ev,
      coalesce(pk.must, 0) AS must, coalesce(pk.maybe, 0) AS maybe, coalesce(pk.seen, 0) AS seen, coalesce(pk.skip, 0) AS skip, coalesce(pk.rated, 0) AS rated,
      tz.taste, coalesce(rv.reviews, 0) AS reviews, ppl.first_seen > ${since} AS is_new
    FROM ppl LEFT JOIN ev USING (person) LEFT JOIN pk USING (person) LEFT JOIN tz USING (person) LEFT JOIN rv USING (person)`);

  const [dev] = await q(`SELECT count(*)::int AS devices, count(*) FILTER (WHERE last_seen > ${since})::int AS active_devices,
      count(*) FILTER (WHERE first_seen > ${since})::int AS new_devices,
      (SELECT count(DISTINCT device) FROM events WHERE ts > ${since})::int AS devices_with_events,
      (SELECT count(*) FROM devices d WHERE NOT EXISTS (SELECT 1 FROM events e WHERE e.device = d.id))::int AS devices_no_events
    FROM devices`);
  const [acc] = await q(`SELECT count(*)::int AS accounts, (SELECT count(DISTINCT device) FROM device_accounts)::int AS signed_devices FROM accounts`);

  const people = rows.map((r) => {
    let t: ReturnType<typeof tasteInfo> = null;
    try { t = tasteInfo(r.taste); } catch {}
    const n = (k: string) => Number(r[k] ?? 0);
    return {
      id: String(r.id), signed: !!r.signed, devices: n("devices"), installed: !!r.installed, isNew: !!r.is_new,
      firstSeen: r.first_seen, lastSeen: r.last_seen, lastActive: r.last_ev ?? null,
      views: n("views"), films: n("films"), filmsAll: n("films_all"), trailers: n("trailers"), searches: n("searches"), shares: n("shares"),
      days: n("days"), daysAll: n("days_all"),
      must: n("must"), maybe: n("maybe"), seen: n("seen"), skip: n("skip"), rated: n("rated"), reviews: n("reviews"),
      taste: !!t?.set, tasteLoves: t?.loves.length ?? 0, tasteAvoids: t?.avoids.length ?? 0,
      tasteTop: (t?.loves ?? []).slice(0, 4).map((x) => x.v),
    };
  });
  const activeIn = people.filter((p) => p.lastActive || p.isNew);

  // segments: signed in vs not, among people active in the period
  const seg = (list: typeof people) => {
    const N = list.length || 1, avg = (f: (p: (typeof people)[number]) => number) => list.reduce((a, p) => a + f(p), 0) / N, share = (f: (p: (typeof people)[number]) => boolean) => list.filter(f).length / N;
    return {
      people: list.length, devices: list.reduce((a, p) => a + p.devices, 0),
      avgFilms: avg((p) => p.films), avgDays: avg((p) => p.days), avgShortlist: avg((p) => p.must + p.maybe),
      taste: share((p) => p.taste), shortlisted: share((p) => p.must + p.maybe > 0), rated: share((p) => p.rated > 0),
      reviewed: share((p) => p.reviews > 0), returning: share((p) => p.days >= 2), installed: share((p) => p.installed), trailer: share((p) => p.trailers > 0),
    };
  };
  const signedIn = activeIn.filter((p) => p.signed), anon = activeIn.filter((p) => !p.signed);
  const withTaste = activeIn.filter((p) => p.taste), noTaste = activeIn.filter((p) => !p.taste);

  const bucket = (vals: number[], edges: [string, number, number][]) => edges.map(([label, lo, hi]) => ({ label, n: vals.filter((v) => v >= lo && v <= hi).length }));
  const shortlistDist = bucket(activeIn.map((p) => p.must + p.maybe), [["None", 0, 0], ["1–5", 1, 5], ["6–15", 6, 15], ["16–30", 16, 30], ["31+", 31, 1e9]]);
  const filmsDist = bucket(activeIn.map((p) => p.films), [["None", 0, 0], ["1", 1, 1], ["2–5", 2, 5], ["6–15", 6, 15], ["16–40", 16, 40], ["41+", 41, 1e9]]);
  const daysDist = bucket(activeIn.map((p) => p.days), [["1 day", 0, 1], ["2 days", 2, 2], ["3–4 days", 3, 4], ["5–7 days", 5, 7], ["8+ days", 8, 1e9]]);

  // what taste profiles ask for, counted per person (all people, not only this period)
  const tasteRows = await q(`${PERSON} SELECT DISTINCT ON (dv.person) t.data FROM tastes t JOIN dv ON dv.device = t.device ORDER BY dv.person, t.updated DESC`);
  const love = new Map<string, number>(), avoid = new Map<string, number>();
  let tasteDims = 0, tastePeople = 0;
  for (const r of tasteRows) {
    let t: ReturnType<typeof tasteInfo> = null;
    try { t = tasteInfo(r.data); } catch {}
    if (!t?.set) continue;
    tastePeople++;
    tasteDims += new Set([...t.loves, ...t.avoids].map((x) => x.dim)).size;
    for (const x of t.loves) love.set(`${x.dim}|${x.v}`, (love.get(`${x.dim}|${x.v}`) ?? 0) + 1);
    for (const x of t.avoids) avoid.set(`${x.dim}|${x.v}`, (avoid.get(`${x.dim}|${x.v}`) ?? 0) + 1);
  }
  const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => { const [dim, v] = k.split("|"); return { dim, value: v, n }; });

  // cohorts: people by the day they first came, and how many came back on a later day
  const cohort = await q(`${PERSON},
    first AS (SELECT person, min(first_seen) AS f FROM dv GROUP BY person),
    act AS (SELECT DISTINCT dv.person, date_trunc('day', e.ts AT TIME ZONE '${TZ}') AS d FROM events e JOIN dv ON dv.device = e.device)
    SELECT to_char(date_trunc('day', first.f AT TIME ZONE '${TZ}'), 'YYYY-MM-DD') AS day, count(DISTINCT first.person)::int AS people,
      count(DISTINCT act.person) FILTER (WHERE act.d > date_trunc('day', first.f AT TIME ZONE '${TZ}'))::int AS came_back,
      count(DISTINCT act.person) FILTER (WHERE act.d >= date_trunc('day', first.f AT TIME ZONE '${TZ}') + interval '7 days')::int AS after_week
    FROM first LEFT JOIN act USING (person) WHERE first.f > ${since} GROUP BY 1 ORDER BY 1`);

  // the people table: most active first, capped so the response stays small
  const table = [...activeIn].sort((a, b) => b.views + 3 * (b.must + b.maybe) - (a.views + 3 * (a.must + a.maybe))).slice(0, 600);

  return json({
    days, generated: new Date().toISOString(),
    counts: {
      ...dev, ...acc,
      people: people.length, peopleActive: activeIn.length, peopleNew: activeIn.filter((p) => p.isNew).length,
      signedActive: signedIn.length, multiDevice: people.filter((p) => p.devices > 1).length,
    },
    segments: { signedIn: seg(signedIn), anonymous: seg(anon), withTaste: seg(withTaste), noTaste: seg(noTaste), all: seg(activeIn) },
    dists: { shortlist: shortlistDist, films: filmsDist, days: daysDist },
    taste: { people: tastePeople, avgDims: tastePeople ? tasteDims / tastePeople : 0, love: top(love), avoid: top(avoid) },
    cohorts: cohort,
    people: table, peopleTotal: activeIn.length,
  });
}

/** One person's history: shortlist, taste and a timeline of what they did, newest first. */
async function detail(q: Q, id: string) {
  if (!/^[0-9a-f]{10}$/.test(id)) return json({ error: "bad id" }, { status: 400 });
  const devs = await q(`${PERSON} SELECT device, signed, first_seen, last_seen, standalone FROM dv WHERE left(md5(person), 10) = $1`, [id]);
  if (!devs.length) return json({ error: "not found" }, { status: 404 });
  const ids = devs.map((d) => String(d.device));
  const title = (s: unknown) => (s ? BY_SLUG[String(s)]?.t ?? String(s) : null);
  const ev = await q(`SELECT ts, type, slug, CASE WHEN type IN ('search','filter','sort','pick') THEN val END AS val, num, device FROM events
    WHERE device = ANY($1) AND type <> 'taste' ORDER BY ts DESC LIMIT 400`, [ids]);
  const picks = await q(`SELECT DISTINCT ON (slug) slug, pick, stars, updated FROM picks WHERE device = ANY($1) ORDER BY slug, updated DESC`, [ids]);
  const [t] = await q(`SELECT data, updated FROM tastes WHERE device = ANY($1) ORDER BY updated DESC LIMIT 1`, [ids]);
  let taste: ReturnType<typeof tasteInfo> = null;
  try { taste = tasteInfo(t?.data); } catch {}
  const devIndex = new Map(ids.map((d, i) => [d, i + 1]));
  return json({
    id, signed: devs.some((d) => d.signed), devices: devs.map((d, i) => ({ n: i + 1, firstSeen: d.first_seen, lastSeen: d.last_seen, installed: !!d.standalone })),
    taste: taste && { ...taste, updated: t?.updated },
    picks: picks.map((p) => ({ slug: p.slug, title: title(p.slug), pick: p.pick, stars: p.stars == null ? null : Number(p.stars), updated: p.updated })),
    timeline: ev.map((e) => ({ ts: e.ts, type: e.type, slug: e.slug, title: title(e.slug), val: e.val, num: e.num == null ? null : Number(e.num), device: devIndex.get(String(e.device)) ?? 1 })),
  });
}
