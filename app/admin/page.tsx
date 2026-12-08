"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

/* ---------------- types ---------------- */
type FilmRow = {
  slug: string; title: string; section: string; group: string; year: number | null; languages: string[]; countries: string[]; genres: string[]; critics: number | null;
  views: number; viewers: number; trailers: number; shares: number; views24: number; viewsPrev24: number; must: number; maybe: number; seen: number; skip: number;
  ratings: number; avg: number | null; reviews: number; shortlistRate: number | null; trailerRate: number | null; buzz: number; tags: string;
};
type TagRow = { tag: string; tone: "positive" | "mixed" | "negative"; n: number };
type FacetRow = { value: string; views: number; shortlist: number; films: number };
type Stats = {
  generated: string; days: number;
  overview: Record<string, number | null>;
  daily: { day: string; views: number; active: number }[];
  hourly: { h: number; views: number }[];
  films: FilmRow[];
  facets: Record<"section" | "language" | "country" | "genre", FacetRow[]>;
  searches: { top: { q: string; n: number; min_results: number }[]; zero: { q: string; n: number }[] };
  filters: { val: string; n: number }[];
  ratingDist: { stars: number; n: number }[];
  taste: Record<string, { value: string; love: number; avoid: number }[]>;
  prefs: Record<string, Record<string, number>>;
  compare: { slug: string; title: string; audience: number; critics: number; ratings: number; gap: number }[];
  reviewers: { who: string; who_full: string; name: string; renamed: number; verified: boolean; email: string | null; reviews: number; avg: number; last: string; hidden: number; samePhone: number; sameNetwork: number }[];
  tags: {
    top: (TagRow & { films: number; avgStars: number | null })[];
    films: { slug: string; title: string; total: number; positive: number; mixed: number; negative: number; top: TagRow[] }[];
  };
};
type AdminReview = { id: string; ts: string; slug: string; name: string; who: string; who_full: string; verified: boolean; stars: number; body: string; status: string; reports: number };

const KEY = "iffk26.adminkey";
const fmt = (n: number | null | undefined, d = 0) => (n == null ? "–" : n.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d }));
const pct = (n: number | null) => (n == null ? "–" : `${Math.round(n * 100)}%`);

/* ---------------- small charts (one series each, single hue, hover tooltips) ---------------- */
function Columns({ data, label, height = 150, xLabel }: { data: { x: string; y: number; tip: string }[]; label: string; height?: number; xLabel?: (x: string, i: number) => string | null }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <p className="note">No data yet for this period.</p>;
  const max = Math.max(1, ...data.map((d) => d.y));
  const W = 640, H = height, pad = 22, G = 40; // G: left gutter for axis labels
  const bw = (W - G) / data.length;
  const ticks = [...new Set([0, 0.5, 1].map((t) => Math.round(max * t)))];
  return (
    <figure className="chart" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H + pad}`} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => {
          const y = H - (t / max) * (H - 10);
          return <g key={t}><line x1={G} x2={W} y1={y} y2={y} className="grid" /><text x={G - 6} y={y + 4} className="tick" textAnchor="end">{t.toLocaleString("en-IN")}</text></g>;
        })}
        {data.map((d, i) => {
          const h = Math.max(d.y ? 2 : 0, (d.y / max) * (H - 10));
          const w = Math.max(1, Math.min(26, bw - 2)); // thin bars, 2px gap, never wider than 26px
          const x = G + i * bw + (bw - w) / 2;
          const r = Math.min(4, w / 2, h);
          return (
            <g key={d.x} onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)}>
              <rect x={G + i * bw} y={0} width={bw} height={H} fill="transparent" />
              <path className={`col ${hover === i ? "on" : ""}`} d={`M${x},${H} V${H - h + r} Q${x},${H - h} ${x + r},${H - h} H${x + w - r} Q${x + w},${H - h} ${x + w},${H - h + r} V${H} Z`} />
              {xLabel?.(d.x, i) && <text x={x + w / 2} y={H + 15} className="tick" textAnchor="middle">{xLabel(d.x, i)}</text>}
            </g>
          );
        })}
      </svg>
      {hover != null && <div className="tip" style={{ left: `${((G + hover * bw + bw / 2) / W) * 100}%` }}>{data[hover].tip}</div>}
    </figure>
  );
}

function BarList({ rows, value, sub, max }: { rows: { label: string; v: number; href?: string; extra?: string }[]; value?: (v: number) => string; sub?: string; max?: number }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r.v));
  if (!rows.length) return <p className="note">Nothing yet.</p>;
  return (
    <ul className="barlist">
      {sub && <li className="bl-sub">{sub}</li>}
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${value ? value(r.v) : r.v}${r.extra ? `, ${r.extra}` : ""}`}>
          <div className="bl-top">{r.href ? <Link href={r.href} target="_blank">{r.label}</Link> : <span>{r.label}</span>}<b>{value ? value(r.v) : fmt(r.v)}</b></div>
          <div className="bl-bar"><i style={{ width: `${(r.v / m) * 100}%` }} /></div>
          {r.extra && <small>{r.extra}</small>}
        </li>
      ))}
    </ul>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="tile-stat"><span>{label}</span><b>{value}</b>{sub && <small>{sub}</small>}</div>;
}

/* ---------------- login / setup ---------------- */
function Gate({ onKey }: { onKey: (k: string) => void }) {
  const [state, setState] = useState<{ db: boolean; claimed: boolean; env: boolean; canClaim?: boolean; vercelEnv?: string; vars?: string[]; error?: string | null } | null>(null);
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/admin/auth/").then((r) => r.json()).then(setState).catch(() => setState({ db: false, claimed: false, env: false })); }, []);
  const go = async () => {
    setBusy(true); setErr(null);
    const r = await fetch("/api/admin/auth/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }) }).then((x) => x.json()).catch(() => ({ ok: false, reason: "Network error." }));
    setBusy(false);
    if (r.ok) { try { sessionStorage.setItem(KEY, key); } catch {} onKey(key); } else setErr(r.reason || "Wrong passcode.");
  };
  if (!state) return <div className="admin-gate"><p className="note">Checking…</p></div>;
  if (!state.db) {
    return (
      <div className="admin-gate">
        <h1>Insights need a database</h1>
        <p>The app works without one, but usage stats and audience reviews need somewhere to be saved. On Vercel’s free plan this takes about a minute, with no code:</p>
        <ol>
          <li>Open your project on vercel.com and go to <b>Storage</b>.</li>
          <li>Choose <b>Create Database</b> → <b>Neon (Postgres)</b> → the <b>Free</b> plan, and pick a region near India (Singapore or Mumbai).</li>
          <li>Connect it to this project for <b>Production</b> (Preview and Development are optional). Vercel adds <code>DATABASE_URL</code> by itself.</li>
          <li><b>Redeploy</b> the latest deployment, then come back to this page.</li>
        </ol>
        <p className="note">Tables are created automatically on first use.</p>
        <div className="notice" style={{ margin: "18px 0 0" }}>
          <h2>What this deployment sees</h2>
          <p>Environment: <b>{state.vercelEnv}</b>. Database variables: <b>{state.vars?.length ? state.vars.join(", ") : "none"}</b>.</p>
          {state.vars?.length && state.error ? <p className="formerr">The database variable is there but connecting failed: {state.error}</p> : null}
          {!state.vars?.length && state.vercelEnv === "preview" && (
            <p style={{ marginTop: 8 }}>This is a <b>Preview</b> deployment, and the database is only connected to Production. In Vercel open <b>Settings → Environment Variables</b>, edit <code>DATABASE_URL</code> and tick <b>Preview</b> (or reconnect the database with Preview ticked), then redeploy this branch.</p>
          )}
          {!state.vars?.length && state.vercelEnv === "production" && (
            <p style={{ marginTop: 8 }}>The database variable isn’t in this deployment yet. Variables only reach deployments made after they were added, so redeploy.</p>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="admin-gate">
      <h1>{state.claimed ? "Insights" : state.canClaim ? "Set your admin passcode" : "Set the admin passcode in Vercel"}</h1>
      <p>{state.claimed ? "Enter the admin passcode." : state.canClaim
        ? "Local testing: the first passcode entered here becomes the admin passcode. Use at least 8 characters."
        : "For safety, the passcode can only be set in Vercel: Settings → Environment Variables → add ADMIN_KEY with a long passcode for Production and Preview, then redeploy and come back."}</p>
      {(state.claimed || state.canClaim) && <form onSubmit={(e) => { e.preventDefault(); go(); }} className="reviewform">
        <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" placeholder="Passcode" autoFocus />
        {err && <p className="formerr" role="alert">{err}</p>}
        <button className="btn primary block press" disabled={busy || !key}>{busy ? "Checking…" : state.claimed ? "Open insights" : "Set passcode and open"}</button>
      </form>}
      {state.env && <p className="note" style={{ marginTop: 10 }}>The passcode is the ADMIN_KEY set in Vercel.</p>}
    </div>
  );
}

/* ---------------- dashboard ---------------- */
const SORTS: { key: keyof FilmRow | "shortlist"; label: string }[] = [
  { key: "buzz", label: "Buzz" }, { key: "views", label: "Views" }, { key: "viewers", label: "People" }, { key: "shortlist", label: "Shortlisted" },
  { key: "must", label: "Must see" }, { key: "seen", label: "Seen" }, { key: "skip", label: "Not interested" }, { key: "trailers", label: "Trailer plays" },
  { key: "avg", label: "Audience ★" }, { key: "reviews", label: "Reviews" }, { key: "shortlistRate", label: "Shortlist rate" },
];

function Dashboard({ adminKey, onLogout }: { adminKey: string; onLogout: () => void }) {
  const [days, setDays] = useState(30);
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sort, setSort] = useState<(typeof SORTS)[number]["key"]>("buzz");
  const [filter, setFilter] = useState("");
  const [all, setAll] = useState(false);
  const [facet, setFacet] = useState<"section" | "language" | "country" | "genre">("section");
  const [tdim, setTdim] = useState("genre");
  const [reviews, setReviews] = useState<AdminReview[] | null>(null);
  const H = useMemo(() => ({ "x-admin-key": adminKey }), [adminKey]);

  const load = useCallback(async () => {
    setErr(null);
    const r = await fetch(`/api/admin/stats/?days=${days}`, { headers: H });
    if (r.status === 401) return onLogout();
    if (!r.ok) return setErr("Couldn’t load stats.");
    setS(await r.json());
    const rv = await fetch("/api/admin/reviews/", { headers: H });
    if (rv.ok) setReviews((await rv.json()).reviews);
  }, [days, H, onLogout]);
  useEffect(() => { load(); }, [load]);

  const moderate = async (id: string, body: object) => {
    await fetch("/api/admin/reviews/", { method: "POST", headers: { ...H, "content-type": "application/json" }, body: JSON.stringify({ id, ...body }) });
    load();
  };
  const act = async (body: object, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    const r = await fetch("/api/admin/moderation/", { method: "POST", headers: { ...H, "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) alert(d.error || "That didn’t work.");
    load();
  };
  const ban = (kind: "author" | "device" | "ip", ref: { reviewId?: string; who?: string }, label: string) => {
    const what = kind === "author" ? `${label} (the person)` : kind === "device" ? `the phone ${label} used` : `the network ${label} posted from (everyone on it, e.g. shared Wi-Fi)`;
    const reason = prompt(`Ban ${what}? Their reviews will be hidden and they won’t be able to post or report.\n\nReason (only you see it):`, "");
    if (reason === null) return;
    act({ action: "ban", kind, ...ref, reason });
  };
  const exportCsv = async (what: string) => {
    const r = await fetch(`/api/admin/export/?what=${what}&days=${days}`, { headers: H });
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `iffk-${what}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  if (err) return <div className="admin-gate"><p className="formerr">{err}</p><button className="btn quiet" onClick={load}>Try again</button></div>;
  if (!s) return <div className="admin-gate"><p className="note">Loading insights…</p></div>;
  const o = s.overview as Record<string, number>;
  const val = (f: FilmRow, k: string) => (k === "shortlist" ? f.must + f.maybe : (f[k as keyof FilmRow] as number | null) ?? -1);
  const films = s.films
    .filter((f) => !filter || `${f.title} ${f.section} ${f.languages.join(" ")} ${f.countries.join(" ")}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => (val(b, sort) as number) - (val(a, sort) as number));
  const active = films.filter((f) => f.views || f.must || f.maybe || f.seen || f.skip || f.ratings);
  const rows = all ? films : active.slice(0, 25);
  const rising = [...s.films].map((f) => ({ ...f, delta: f.views24 - f.viewsPrev24 })).filter((f) => f.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 8);
  const skipped = [...s.films].filter((f) => f.skip).sort((a, b) => b.skip - a.skip).slice(0, 8);
  const dims = Object.keys(s.taste);
  const dayLabel = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const ratingsTotal = s.ratingDist.reduce((n, r) => n + r.n, 0);
  // every day in the period, including days with no activity, so the timeline reads correctly
  const istToday = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const firstData = s.daily[0]?.day ?? istToday;
  const span = s.days >= 365 ? Math.round((Date.parse(istToday) - Date.parse(firstData)) / 864e5) + 1 : s.days;
  const timeline = Array.from({ length: Math.max(1, span) }, (_, i) => {
    const day = new Date(Date.parse(istToday) - (span - 1 - i) * 864e5).toISOString().slice(0, 10);
    const r = s.daily.find((x) => x.day === day);
    return { day, views: r?.views ?? 0, active: r?.active ?? 0 };
  });

  return (
    <div className="admin">
      <header className="admin-head">
        <div>
          <h1>IFFK 2026 insights</h1>
          <p className="note">Updated {new Date(s.generated).toLocaleString("en-IN", { timeStyle: "short", dateStyle: "medium" })}. All numbers are anonymous.</p>
        </div>
        <div className="admin-actions">
          <div className="seg" style={{ margin: 0 }}>
            {[1, 7, 30, 365].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d === 1 ? "24 hours" : d === 365 ? "All" : `${d} days`}</button>)}
          </div>
          <button className="chip press" onClick={load}>Refresh</button>
          <button className="chip press" onClick={onLogout}>Lock</button>
        </div>
      </header>

      <section className="tiles">
        <Tile label="People using the app" value={fmt(o.devices)} sub={`${fmt(o.active)} active in period, ${fmt(o.active_today)} today`} />
        <Tile label="Installed as an app" value={fmt(o.installed)} sub={o.devices ? `${pct(o.installed / o.devices)} of people` : undefined} />
        <Tile label="Film page views" value={fmt(o.views)} sub={o.viewers ? `${fmt(o.views / o.viewers, 1)} films per person` : undefined} />
        <Tile label="Trailer plays" value={fmt(o.trailers)} />
        <Tile label="On shortlists" value={fmt(o.shortlisted)} sub={`${fmt(o.skipped)} marked not interested`} />
        <Tile label="Audience ratings" value={fmt(o.ratings)} sub={o.avg_rating ? `average ${fmt(o.avg_rating, 1)} ★` : undefined} />
        <Tile label="Reviews" value={fmt(o.reviews)} sub={`by ${fmt(o.reviewers)} ${o.reviewers === 1 ? "person" : "people"}, ${o.pending ? `${o.pending} waiting for approval, ` : ""}${o.flagged ? `${o.flagged} need a look` : "none flagged"}`} />
        <Tile label="People using hashtags" value={fmt(o.taggers)} sub={`${fmt(s.tags.top.reduce((n, t) => n + t.n, 0))} tags on ${fmt(s.tags.films.length)}${s.tags.films.length >= 40 ? "+" : ""} films`} />
        <Tile label="Taste profiles" value={fmt(o.tastes)} sub={`${fmt(o.searches)} searches, ${fmt(o.shares)} shares`} />
      </section>

      <section className="panel two">
        <div>
          <h2>Film views per day</h2>
          <Columns label="Film page views per day" data={timeline.map((d) => ({ x: d.day, y: d.views, tip: `${dayLabel(d.day)}: ${fmt(d.views)} views` }))}
            xLabel={(x, i) => (timeline.length <= 8 || i % Math.ceil(timeline.length / 7) === 0 || i === timeline.length - 1 ? dayLabel(x) : null)} />
        </div>
        <div>
          <h2>People active per day</h2>
          <Columns label="Active people per day" data={timeline.map((d) => ({ x: d.day, y: d.active, tip: `${dayLabel(d.day)}: ${fmt(d.active)} people` }))}
            xLabel={(x, i) => (timeline.length <= 8 || i % Math.ceil(timeline.length / 7) === 0 || i === timeline.length - 1 ? dayLabel(x) : null)} />
        </div>
      </section>

      <section className="panel two">
        <div>
          <h2>When people browse</h2>
          <p className="note">Film views by hour of day, India time.</p>
          <Columns label="Views by hour of day" height={120} data={Array.from({ length: 24 }, (_, h) => ({ x: String(h), y: s.hourly.find((r) => r.h === h)?.views ?? 0, tip: `${h}:00–${h + 1}:00: ${fmt(s.hourly.find((r) => r.h === h)?.views ?? 0)} views` }))}
            xLabel={(x) => (Number(x) % 3 === 0 ? `${x}h` : null)} />
        </div>
        <div>
          <h2>How people rate films</h2>
          <BarList sub={`${fmt(ratingsTotal)} ratings in the app`} rows={[5, 4, 3, 2, 1].map((st) => ({ label: `${"★".repeat(st)}`, v: s.ratingDist.find((r) => r.stars === st)?.n ?? 0, extra: ratingsTotal ? pct((s.ratingDist.find((r) => r.stars === st)?.n ?? 0) / ratingsTotal) : undefined }))} />
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Films</h2>
          <div className="admin-actions">
            <input className="admin-input" placeholder="Filter by title, section, language…" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <select className="admin-input" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort by">
              {SORTS.map((x) => <option key={x.key} value={x.key}>Sort: {x.label}</option>)}
            </select>
          </div>
        </div>
        <p className="note">Buzz combines reach, Must see and Maybe picks, trailer plays, reviews and ratings, relative to the busiest film (100). Shortlist rate is the share of people who opened the film and then shortlisted it.</p>
        <div className="tablewrap">
          <table className="admin-table">
            <thead><tr><th>Film</th><th>Buzz</th><th>Views</th><th>People</th><th>Must see</th><th>Maybe</th><th>Seen</th><th>Not int.</th><th>Trailer</th><th>Audience ★</th><th>Reviews</th><th>Shortlist rate</th></tr></thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.slug}>
                  <td><Link href={`/film/${f.slug}/`} target="_blank">{f.title}</Link><small>{f.section}</small>{f.tags && <small className="tagline">{f.tags}</small>}</td>
                  <td><div className="buzz"><i style={{ width: `${f.buzz}%` }} /><span>{f.buzz}</span></div></td>
                  <td>{fmt(f.views)}</td><td>{fmt(f.viewers)}</td><td>{fmt(f.must)}</td><td>{fmt(f.maybe)}</td><td>{fmt(f.seen)}</td><td>{fmt(f.skip)}</td>
                  <td>{fmt(f.trailers)}</td><td>{f.avg ? `${fmt(f.avg, 1)} (${f.ratings})` : "–"}</td><td>{fmt(f.reviews)}</td><td>{pct(f.shortlistRate)}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={12} className="note">No activity yet. Numbers appear as people use the app.</td></tr>}
            </tbody>
          </table>
        </div>
        <button className="linkbtn" style={{ marginTop: 10 }} onClick={() => setAll(!all)}>{all ? "Show films with activity only" : `Show all ${films.length} films`}</button>
      </section>

      <section className="panel three">
        <div>
          <h2>Rising in the last 24 hours</h2>
          <BarList rows={rising.map((f) => ({ label: f.title, v: f.delta, href: `/film/${f.slug}/`, extra: `${f.views24} views today, ${f.viewsPrev24} the day before` }))} value={(v) => `+${v}`} />
        </div>
        <div>
          <h2>Most marked not interested</h2>
          <BarList rows={skipped.map((f) => ({ label: f.title, v: f.skip, href: `/film/${f.slug}/`, extra: f.viewers ? `${pct(f.skip / f.viewers)} of people who opened it` : undefined }))} />
        </div>
        <div>
          <h2>Audience vs critics</h2>
          <p className="note">Films with 3+ app ratings. Audience stars × 2 against the IMDb, Letterboxd and MUBI average.</p>
          <BarList rows={s.compare.slice(0, 5).map((c) => ({ label: c.title, v: Math.max(0, c.gap), href: `/film/${c.slug}/`, extra: `audience ${c.audience} vs ${c.critics} (${c.ratings} ratings)` }))} value={(v) => `+${v}`} sub="Audience likes more than critics" />
          <BarList rows={[...s.compare].reverse().filter((c) => c.gap < 0).slice(0, 5).map((c) => ({ label: c.title, v: -c.gap, href: `/film/${c.slug}/`, extra: `audience ${c.audience} vs ${c.critics}` }))} value={(v) => `−${v}`} sub="Audience likes less" />
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Interest by {facet}</h2>
          <div className="seg" style={{ margin: 0 }}>{(["section", "language", "country", "genre"] as const).map((k) => <button key={k} aria-pressed={facet === k} onClick={() => setFacet(k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div>
        </div>
        <BarList rows={s.facets[facet].map((r) => ({ label: r.value, v: r.views, extra: `${fmt(r.shortlist)} shortlisted across ${r.films} film${r.films === 1 ? "" : "s"}` }))} value={(v) => `${fmt(v)} views`} />
      </section>

      <section className="panel two">
        <div>
          <div className="panel-head">
            <h2>What the audience loves and avoids</h2>
            <select className="admin-input" value={tdim} onChange={(e) => setTdim(e.target.value)} aria-label="Taste dimension">
              {(dims.length ? dims : ["genre"]).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <p className="note">From {fmt(o.tastes)} taste profiles.</p>
          <BarList rows={(s.taste[tdim] ?? []).map((r) => ({ label: r.value, v: r.love, extra: r.avoid ? `${r.avoid} avoid` : undefined }))} value={(v) => `${v} love`} />
          {Object.keys(s.prefs.era ?? {}).length > 0 && (
            <p className="note" style={{ marginTop: 10 }}>
              New or classic: {Object.entries(s.prefs.era).map(([k, v]) => `${k} ${v}`).join(", ")}. Max running time: {Object.entries(s.prefs.maxRuntime).map(([k, v]) => `${k === "any" ? "any" : `${k} min`} ${v}`).join(", ")}.
            </p>
          )}
        </div>
        <div>
          <h2>What people search for</h2>
          <BarList rows={s.searches.top.slice(0, 12).map((r) => ({ label: r.q, v: r.n }))} />
          <h3 className="subh">Searches that found nothing</h3>
          <p className="note">Hints at missing films, other spellings or titles to add as aliases.</p>
          <BarList rows={s.searches.zero.slice(0, 10).map((r) => ({ label: r.q, v: r.n }))} />
        </div>
      </section>

      <section className="panel">
        <h2>Popular filters</h2>
        <BarList rows={s.filters.slice(0, 15).map((r) => ({ label: r.val.replace(":", ": "), v: r.n }))} />
      </section>

      <section className="panel two">
        <div>
          <h2>What people say</h2>
          <p className="note">Suggested hashtags people added to their reviews and private notes, one count per person per film. Average stars shows how much the people using the tag liked the film.</p>
          <BarList rows={s.tags.top.slice(0, 18).map((t) => ({ label: `#${t.tag}`, v: t.n, extra: `${t.tone}, on ${t.films} film${t.films === 1 ? "" : "s"}${t.avgStars ? `, average ${fmt(t.avgStars, 1)} ★` : ""}` }))} />
        </div>
        <div>
          <h2>Most talked-about films</h2>
          <p className="note">Films with the most hashtags, split into positive, mixed and negative.</p>
          {!s.tags.films.length && <p className="note">Nothing yet.</p>}
          <ul className="tagfilms">
            {s.tags.films.slice(0, 15).map((f) => (
              <li key={f.slug}>
                <div className="bl-top"><Link href={`/film/${f.slug}/`} target="_blank">{f.title}</Link><b>{f.total}</b></div>
                <div className="tonebar" title={`${f.positive} positive, ${f.mixed} mixed, ${f.negative} negative`}>
                  {(["positive", "mixed", "negative"] as const).filter((k) => f[k] > 0).map((k) => <i key={k} className={k} style={{ flex: f[k] }} />)}
                </div>
                <div className="htags">{f.top.map((t) => <span key={t.tag} className={`htag ${t.tone}`}>#{t.tag} {t.n}</span>)}</div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Reviewers</h2><span className="note">One name per Google account (or per phone, if Google sign-in is off). The ID tells apart different people who use the same name. “Shares a phone” means other reviewers posted from, or signed in on, the same phone: a strong sign of fake accounts. “Shares a network” is common on festival Wi-Fi and only worth a look together with other signs.</span></div>
        {!s.reviewers.length ? <p className="note">No reviewers yet.</p> : (
          <div className="tablewrap">
            <table className="admin-table">
              <thead><tr><th>Name</th><th>ID</th><th>Verified</th><th>Reviews</th><th>Average ★</th><th>Hidden</th><th>Shares a phone</th><th>Shares a network</th><th>Name changed</th><th>Last review</th><th></th></tr></thead>
              <tbody>
                {s.reviewers.map((r) => (
                  <tr key={r.who}>
                    <td>{r.name}</td><td><code>{r.who}</code></td><td>{r.verified ? (r.email ?? "Google") : "Phone only"}</td><td>{fmt(r.reviews)}</td><td>{fmt(r.avg, 1)}</td><td>{fmt(r.hidden)}</td>
                    <td className={r.samePhone ? "flag" : undefined}>{r.samePhone ? `with ${r.samePhone}` : "–"}</td><td>{r.sameNetwork ? `with ${r.sameNetwork}` : "–"}</td>
                    <td>{r.renamed ? "Yes" : "No"}</td>
                    <td>{new Date(r.last).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td>
                    <td><span className="admin-actions">
                      <button className="chip press" onClick={() => { const n = prompt(`New name for ${r.name}:`, r.name); if (n) act({ action: "rename", who: r.who_full, name: n }); }}>Rename</button>
                      <button className="chip press" onClick={() => ban("author", { who: r.who_full }, r.name)}>Ban</button>
                    </span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Audience reviews</h2><span className="note">{reviews?.length ?? 0} total. Waiting for approval first, then reported ones.</span></div>
        {!reviews?.length && <p className="note">No reviews yet.</p>}
        {reviews?.map((r) => (
          <article key={r.id} className={`areview mod ${r.status === "hidden" ? "hidden" : ""} ${r.status === "pending" ? "pending" : ""}`}>
            <header>
              <b>{r.name} <code className="who">{r.who}{r.verified ? " ✓ Google" : ""}</code> <span className="stars">{"★".repeat(r.stars)}</span></b>
              <small><Link href={`/film/${r.slug}/`} target="_blank">{s.films.find((f) => f.slug === r.slug)?.title ?? r.slug}</Link> · {new Date(r.ts).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</small>
            </header>
            <p>{r.body}</p>
            <footer>
              <small>{r.status === "visible" ? "Visible" : r.status === "pending" ? "Waiting for approval" : "Hidden"}{r.reports ? `, reported ${r.reports}×` : ""}</small>
              <span className="admin-actions">
                {r.status === "pending" && <button className="chip press" onClick={() => moderate(r.id, { status: "visible" })}>Approve</button>}
                {r.status === "visible" ? <button className="chip press" onClick={() => moderate(r.id, { status: "hidden" })}>Hide</button> : r.status === "hidden" ? <button className="chip press" onClick={() => moderate(r.id, { status: "visible" })}>Show</button> : null}
                <button className="chip press" onClick={() => ban("author", { reviewId: r.id }, r.name)}>Ban person</button>
                <button className="chip press" onClick={() => ban("device", { reviewId: r.id }, r.name)}>Ban phone</button>
                <button className="chip press" onClick={() => ban("ip", { reviewId: r.id }, r.name)}>Ban network</button>
                <button className="chip press" onClick={() => confirm("Delete this review permanently?") && moderate(r.id, { delete: true })}>Delete</button>
              </span>
            </footer>
          </article>
        ))}
      </section>

      <Safety H={H} onChange={load} />

      <section className="panel">
        <h2>Export for later</h2>
        <p className="note">CSV files you can open in a spreadsheet or keep for next year’s planning. “All events” covers the period picked at the top ({days === 365 ? "all time" : `last ${days} day${days === 1 ? "" : "s"}`}), the latest 35,000 rows (a function response on Vercel is limited to about 4.5 MB; pick a shorter period for complete days).</p>
        <div className="admin-actions" style={{ marginTop: 10, flexWrap: "wrap" }}>
          {[["events", "All events"], ["picks", "Shortlists and ratings"], ["reviews", "Reviews"], ["tastes", "Taste profiles"], ["reviewers", "Reviewers"], ["tags", "Hashtags"], ["devices", "Devices"]].map(([k, l]) => (
            <button key={k} className="chip press" onClick={() => exportCsv(k)}>{l} (CSV)</button>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ---------------- safety: hold queue, banned words, bans, storage ---------------- */
type SafetyData = { settings: { mode: "open" | "first" | "all"; words: string[] }; bans: { kind: string; value: string; reason: string | null; created: string }[]; storage: { bytes: number; eventLimit: number; max: number } };
function Safety({ H, onChange }: { H: Record<string, string>; onChange: () => void }) {
  const [d, setD] = useState<SafetyData | null>(null);
  const [mode, setMode] = useState<"open" | "first" | "all">("open");
  const [words, setWords] = useState("");
  const [saved, setSaved] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/moderation/", { headers: H });
    if (!r.ok) return;
    const j: SafetyData = await r.json();
    setD(j); setMode(j.settings.mode); setWords(j.settings.words.join(", "));
  }, [H]);
  useEffect(() => { load(); }, [load]);
  const post = async (body: object) => {
    await fetch("/api/admin/moderation/", { method: "POST", headers: { ...H, "content-type": "application/json" }, body: JSON.stringify(body) });
    await load(); onChange();
  };
  if (!d) return null;
  const mb = (b: number) => `${Math.round(b / 1048576)} MB`;
  const KIND: Record<string, string> = { author: "Person", device: "Phone", ip: "Network" };
  return (
    <section className="panel two">
      <div>
        <h2>Safety</h2>
        <label className="admin-field">New reviews
          <select className="admin-input" value={mode} onChange={(e) => { setMode(e.target.value as typeof mode); setSaved(false); }}>
            <option value="open">Go live straight away</option>
            <option value="first">Hold each person’s first review for approval</option>
            <option value="all">Hold every review for approval</option>
          </select>
        </label>
        <label className="admin-field">Extra words that send a review to the hold queue
          <textarea className="admin-input" rows={3} value={words} onChange={(e) => { setWords(e.target.value); setSaved(false); }} placeholder="Separate with commas. Common English and Malayalam abuse is already included." />
        </label>
        <button className="chip press" onClick={async () => { await post({ action: "settings", mode, words }); setSaved(true); }}>{saved ? "Saved" : "Save"}</button>
        <h3 className="subh">Database storage</h3>
        <div className="bl-bar" style={{ height: 8 }}><i style={{ width: `${Math.min(100, (d.storage.bytes / d.storage.max) * 100)}%`, background: d.storage.bytes > d.storage.eventLimit ? "var(--kumkum)" : undefined }} /></div>
        <p className="note" style={{ marginTop: 6 }}>{mb(d.storage.bytes)} of the free plan’s 1 GB. {d.storage.bytes > d.storage.eventLimit
          ? "Usage events are paused to keep space for reviews. Export events and delete old ones, or upgrade Neon."
          : `Above ${mb(d.storage.eventLimit)}, usage events pause automatically so reviews keep working.`}</p>
      </div>
      <div>
        <h2>Bans</h2>
        <p className="note">Banned people, phones and networks can’t post or report reviews or sign in. Ban from a review or a reviewer above.</p>
        {!d.bans.length ? <p className="note">No bans.</p> : (
          <ul className="barlist">
            {d.bans.map((b) => (
              <li key={b.kind + b.value}>
                <div className="bl-top"><span>{KIND[b.kind] ?? b.kind} <code className="who">{b.value.replace(/^g:/, "").slice(0, 8)}</code></span>
                  <button className="chip press" onClick={() => post({ action: "unban", kind: b.kind, value: b.value })}>Unban</button></div>
                <small>{b.reason || "No reason given"}, {new Date(b.created).toLocaleDateString("en-IN", { dateStyle: "medium" })}</small>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default function AdminPage() {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => { try { setKey(sessionStorage.getItem(KEY)); } catch {} }, []);
  const logout = useCallback(() => { try { sessionStorage.removeItem(KEY); } catch {} setKey(null); }, []);
  return <main className="adminpage">{key ? <Dashboard adminKey={key} onLogout={logout} /> : <Gate onKey={setKey} />}</main>;
}
