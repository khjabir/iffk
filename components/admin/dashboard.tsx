"use client";
import { fmtStars } from "@/lib/stars";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PeopleTab } from "./people";
import { PostsTab } from "./posts";
import { WinnersTab } from "./winners";
import { BY_SLUG } from "@/lib/data";
import { BarList, Columns, Diverging, Funnel, Heatmap, Kpi, Legend, Limited, LineChart, Scatter, StackedColumns, ToneBar, fmt, pct } from "./charts";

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
  films: FilmRow[];
  facets: Record<"section" | "language" | "country" | "genre", FacetRow[]>;
  searches: { top: { q: string; n: number; min_results: number }[]; zero: { q: string; n: number }[] };
  filters: { val: string; n: number }[];
  ratingDist: { stars: number; n: number }[];
  taste: Record<string, { value: string; love: number; avoid: number }[]>;
  prefs: Record<string, Record<string, number>>;
  reviewers: { who: string; who_full: string; name: string; renamed: number; verified: boolean; email: string | null; reviews: number; avg: number; last: string; hidden: number; samePhone: number; sameNetwork: number; photo?: string | null; rid?: string | null }[];
  tags: {
    top: (TagRow & { films: number; avgStars: number | null })[];
    films: { slug: string; title: string; total: number; positive: number; mixed: number; negative: number; top: TagRow[] }[];
  };
  compare: Record<"active" | "active_prev" | "views" | "views_prev" | "trailers" | "trailers_prev" | "picks" | "picks_prev" | "rates" | "rates_prev" | "reviews" | "reviews_prev" | "new" | "new_prev", number>;
  daily2: { day: string; views: number; trailers: number; picks: number; rates: number; active: number; new: number }[];
  reviewDaily: { day: string; reviews: number; reviewers: number }[];
  heat: { dow: number; h: number; n: number }[];
  funnel: Record<"opened" | "trailer" | "shortlisted" | "seen" | "rated" | "reviewed", number>;
  trailerEffect: { with_n: number; with_s: number; without_n: number; without_s: number };
  engagement: { people: number; returning: number; avgDays: number; avgFilms: number; depth: { label: string; n: number }[] };
  polarizing: { slug: string; title: string; n: number; avg: number; sd: number; loved: number; disliked: number }[];
  gems: { slug: string; title: string; section: string; viewers: number; audience: number | null; ratings: number; critics: number | null }[];
  demand: { slug: string; title: string; must: number; maybe: number; seen: number; screenings: number; perScreening: number | null }[];
  scheduleKnown: boolean;
  together: { a: string; b: string; aTitle: string; bTitle: string; n: number; lift: number }[];
  scatter: { slug: string; title: string; audience: number; critics: number; ratings: number }[];
  reviewStats: { n: number; avg_len: number | null; with_tags: number; edited: number };
  usage: Record<"installs" | "offline" | "sharers" | "searchers" | "tasters", number>;
  reviewShares?: {
    opened: number; shared: number; cancelled: number; sharers: number; openers: number; own: number; other: number;
    actions: Count[]; shapes: Count[]; styles: Count[]; photo: Count[];
    top: { id: string; slug: string; name: string; stars: number; body: string; likes: number; shares: number; sharers: number; by_author: boolean; opens: number; openers: number }[];
    arrivals: { opens: number; people: number; new_people: number };
  };
  extra?: {
    net: { kinds: { val: string; n: number; people: number; secs: number | null }[]; hourly: { h: number; n: number }[] };
    offlineSaves: CountP[]; installs: CountP[]; sorts: CountP[];
    trust: { added: number; removed: number; people: number };
    plans: { reservers?: number; reserved?: number; missers?: number; missed?: number; planners?: number };
    likes: { likes?: number; likers?: number; top: { id: string; slug: string; name: string; stars: number; body: string; likes: number }[] };
    homecards?: CountP[]; invite?: CountP[]; watched?: CountP[]; note?: CountP[]; export?: CountP[]; recap?: { openers?: number; sharers?: number; shares?: number; films?: number | null }; recapKinds?: CountP[];
  };
};
type Count = { label: string; n: number };
type CountP = Count & { people: number };
type AdminReview = { id: string; ts: string; slug: string; name: string; who: string; who_full: string; verified: boolean; stars: number; body: string; status: string; reports: number;
  edits: number; edited_at: string | null; deleted_at: string | null; deleted_by: string | null; versions: { version: number; stars: number; body: string; name: string; written: string; replaced: string }[] };

const KEY = "iffk26.adminkey";

const SHARE_ACTION: Record<string, string> = { share: "Shared to an app", save: "Saved the image", "save-fallback": "Saved (phone can’t share images)", link: "Copied the link", text: "Copied the text" };
const SHAPE: Record<string, string> = { story: "Story (9:16)", post: "Post (4:5)" };
const STYLE_NAME: Record<string, string> = { classic: "Classic", glass: "Glass", paper: "Paper", noir: "Noir" };
const NET: Record<string, string> = { slow: "Page took over 3.5 s to open", stuck: "Still loading after 12 s", offline: "Tapped while offline", retry: "Tapped “Try again”" };
const HOMECARD: Record<string, string> = { rate: "Rated a film from the Home “How was it?” card", missed: "Marked a film missed from Home", later: "Put off the Home rating card", next: "Opened their next screening from Home", map: "Got directions from Home", soon: "Opened “films in the next 2 hours” from Home", recap: "Opened the recap from Home", glimpse: "Opened “Share your IFFK” from Home (no films seen yet)", winner: "Opened a winning film from Home", reply: "Opened a reply from the developer from Home" };
const NOTE: Record<string, string> = { open: "Read the developer’s note (from Home)", "open-profile": "Read the developer’s note (from Profile)", like: "Liked the developer’s note", reply: "Replied to the developer’s note", hide: "Closed the note card without reading" };
const WATCHED: Record<string, string> = { iffk: "Chose which IFFK screening they saw a film at (planned shows fill in by themselves)", elsewhere: "Noted a showing outside IFFK", none: "Cleared where they saw a film" };
const RECAP_KIND: Record<string, string> = { festival: "festival recap", ratings: "ratings", film: "one film", shortlist: "must-see list", plan: "day plan" };
const titleOf = (slug: string) => BY_SLUG[slug]?.t ?? slug;
const n1 = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;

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
const TABS = ["Overview", "People", "Films", "Audience", "Reviews", "Feedback", "Winners", "Posts", "Safety & data"] as const;
type Tab = (typeof TABS)[number];
const DAYNAMES = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
const hour12 = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "am" : "pm"}`;
const TONE: Record<string, string> = { positive: "var(--s2)", mixed: "var(--mid)", negative: "var(--neg)" };

function Panel({ title, note, right, children, className }: { title: string; note?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className ?? ""}`}>
      <div className="card-head"><div><h2>{title}</h2>{note && <p className="note">{note}</p>}</div>{right}</div>
      {children}
    </section>
  );
}
const FilmLink = ({ slug, title }: { slug: string; title: string }) => <Link href={`/film/${slug}/`} target="_blank">{title}</Link>;

function Dashboard({ adminKey, onLogout }: { adminKey: string; onLogout: () => void }) {
  const [days, setDays] = useState(30);
  const [tab, setTab] = useState<Tab>("Overview");
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sort, setSort] = useState<(typeof SORTS)[number]["key"]>("buzz");
  const [filter, setFilter] = useState("");
  const [all, setAll] = useState(false);
  const [facet, setFacet] = useState<"section" | "language" | "country" | "genre">("section");
  const [tdim, setTdim] = useState("genre");
  const [reviews, setReviews] = useState<AdminReview[] | null>(null);
  const [rvFilter, setRvFilter] = useState<"all" | "pending" | "flagged" | "deleted">("all");
  const [rvLimit, setRvLimit] = useState(20);
  const [revLimit, setRevLimit] = useState(15);
  const [fb, setFb] = useState<FeedbackData | null>(null);
  const H = useMemo(() => ({ "x-admin-key": adminKey }), [adminKey]);

  const load = useCallback(async () => {
    setErr(null); setBusy(true);
    try {
      // all three at once; each section fills in as soon as its data arrives
      const rvP = fetch("/api/admin/reviews/", { headers: H }).then(async (rv) => { if (rv.ok) setReviews((await rv.json()).reviews); }).catch(() => {});
      const frP = fetch("/api/admin/feedback/", { headers: H }).then(async (fr) => { if (fr.ok) setFb(await fr.json()); }).catch(() => {});
      const r = await fetch(`/api/admin/stats/?days=${days}`, { headers: H });
      if (r.status === 401) return onLogout();
      if (!r.ok) return setErr("Couldn’t load stats.");
      setS(await r.json());
      await Promise.all([rvP, frP]);
    } finally { setBusy(false); }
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

  /* ---------- derived data ---------- */
  const o = s.overview as Record<string, number>;
  const c = s.compare;
  const istToday = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const firstDay = s.daily2[0]?.day ?? istToday;
  const span = s.days >= 365 ? Math.max(1, Math.round((Date.parse(istToday) - Date.parse(firstDay)) / 864e5) + 1) : s.days === 1 ? 2 : s.days;
  const dayKeys = Array.from({ length: span }, (_, i) => new Date(Date.parse(istToday) - (span - 1 - i) * 864e5).toISOString().slice(0, 10));
  const dayLabel = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const byDay = new Map(s.daily2.map((d) => [d.day, d]));
  const rvByDay = new Map(s.reviewDaily.map((d) => [d.day, d]));
  const series = (k: "views" | "trailers" | "picks" | "rates" | "active" | "new") => dayKeys.map((d) => byDay.get(d)?.[k] ?? 0);
  const rvSeries = dayKeys.map((d) => rvByDay.get(d)?.reviews ?? 0);
  const labels = dayKeys.map(dayLabel);
  const periodName = s.days === 1 ? "last 24 hours" : s.days >= 365 ? "all time" : `last ${s.days} days`;

  const val = (f: FilmRow, k: string) => (k === "shortlist" ? f.must + f.maybe : (f[k as keyof FilmRow] as number | null) ?? -1);
  const films = s.films
    .filter((f) => !filter || `${f.title} ${f.section} ${f.languages.join(" ")} ${f.countries.join(" ")}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => (val(b, sort) as number) - (val(a, sort) as number));
  const activeFilms = films.filter((f) => f.views || f.must || f.maybe || f.seen || f.skip || f.ratings);
  const rows = all ? films : activeFilms.slice(0, 25);
  const rising = [...s.films].map((f) => ({ ...f, delta: f.views24 - f.viewsPrev24 })).filter((f) => f.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 8);
  const skipped = [...s.films].filter((f) => f.skip).sort((a, b) => b.skip - a.skip).slice(0, 8);
  const totalViews = s.films.reduce((a, f) => a + f.views, 0);
  const dims = Object.keys(s.taste);
  const ratingsTotal = s.ratingDist.reduce((n, r) => n + r.n, 0);
  const pending = reviews?.filter((r) => r.status === "pending" && !r.deleted_at).length ?? 0;
  const deletedCount = reviews?.filter((r) => r.deleted_at).length ?? 0;
  const e = s.engagement;

  /* ---------- what stands out ---------- */
  const insights: ReactNode[] = [];
  const topFilm = [...s.films].sort((a, b) => b.views - a.views)[0];
  if (topFilm?.views) insights.push(<><FilmLink slug={topFilm.slug} title={topFilm.title} /> is the most opened film: {fmt(topFilm.views)} views, {pct(topFilm.views / Math.max(1, totalViews))} of all film views.</>);
  if (rising[0]) insights.push(<><FilmLink slug={rising[0].slug} title={rising[0].title} /> is climbing fastest: {fmt(rising[0].views24)} views in the last 24 hours, up from {fmt(rising[0].viewsPrev24)}.</>);
  const t = s.trailerEffect;
  if (t.with_n >= 10 && t.without_n >= 10) {
    const a = t.with_s / t.with_n, b = t.without_s / t.without_n;
    if (b > 0) insights.push(<>People who play a trailer shortlist the film <b>{fmt(a / b, 1)}×</b> as often ({pct(a)} vs {pct(b)} without the trailer).</>);
  }
  const conv = s.films.filter((f) => f.viewers >= 5 && f.shortlistRate != null).sort((a, b) => (b.shortlistRate ?? 0) - (a.shortlistRate ?? 0))[0];
  if (conv) insights.push(<><FilmLink slug={conv.slug} title={conv.title} /> converts best: {pct(conv.shortlistRate)} of people who open it shortlist it.</>);
  const peak = [...s.heat].sort((a, b) => b.n - a.n)[0];
  if (peak) insights.push(<>Busiest time: <b>{DAYNAMES[peak.dow - 1]} around {hour12(peak.h)}</b> (India time).</>);
  if (e.people) insights.push(<>{pct(e.returning / e.people)} of people came back on another day; on average they opened {fmt(e.avgFilms, 1)} films.</>);
  if (s.polarizing[0]) insights.push(<><FilmLink slug={s.polarizing[0].slug} title={s.polarizing[0].title} /> divides the audience most: {s.polarizing[0].loved} loved it, {s.polarizing[0].disliked} disliked it.</>);
  if (fb?.counts.new) insights.push(<><b>{fb.counts.new} new feedback {fb.counts.new === 1 ? "message" : "messages"}</b>{fb.counts.love ? `, and ${fb.counts.love} ${fb.counts.love === 1 ? "person has" : "people have"} sent love so far` : ""}. See the Feedback tab.</>);
  if (s.searches.zero[0]) insights.push(<>Searches for “{s.searches.zero[0].q}” found nothing ({s.searches.zero[0].n}×). Worth checking the spelling or adding the film.</>);

  /* ---------- tabs ---------- */
  const overview = (
    <>
      <div className="kpis">
        <Kpi label="People active" value={fmt(c.active)} cur={c.active} prev={c.active_prev} series={series("active")} sub={`Phones and browsers, each counted once. ${fmt(o.devices)} in total; see People`} />
        <Kpi label="New people" value={fmt(c.new)} cur={c.new} prev={c.new_prev} series={series("new")} />
        <Kpi label="Film page views" value={fmt(c.views)} cur={c.views} prev={c.views_prev} series={series("views")} sub={c.active ? `${fmt(c.views / c.active, 1)} per person` : undefined} />
        <Kpi label="Trailer plays" value={fmt(c.trailers)} cur={c.trailers} prev={c.trailers_prev} series={series("trailers")} />
        <Kpi label="Added to shortlists" value={fmt(c.picks)} cur={c.picks} prev={c.picks_prev} series={series("picks")} sub={`${fmt(o.shortlisted)} on shortlists now`} />
        <Kpi label="Reviews posted" value={fmt(c.reviews)} cur={c.reviews} prev={c.reviews_prev} series={rvSeries} sub={`${fmt(c.rates)} ratings`} />
      </div>

      {insights.length > 0 && (
        <section className="card standout">
          <h2>What stands out</h2>
          <ul>{insights.slice(0, 6).map((x, i) => <li key={i}>{x}</li>)}</ul>
        </section>
      )}

      <div className="grid2">
        <Panel title="Film views per day" note={`India time, ${periodName}.`}>
          <LineChart labels={labels} series={[{ name: "Film views", color: "var(--s1)", values: series("views") }]} tipLabel={(i) => dayLabel(dayKeys[i])} />
        </Panel>
        <Panel title="People per day" note="Returning people used the app on an earlier day too.">
          <StackedColumns labels={labels} tipLabel={(i) => dayLabel(dayKeys[i])}
            series={[{ name: "Returning", color: "var(--s1)", values: dayKeys.map((d) => (byDay.get(d)?.active ?? 0) - (byDay.get(d)?.new ?? 0)) }, { name: "New", color: "var(--s2)", values: series("new") }]} />
        </Panel>
      </div>
      <div className="grid2">
        <Panel title="When people browse" note="Film page views by weekday and hour. Useful for timing announcements.">
          <Heatmap cells={s.heat} />
        </Panel>
        <Panel title="From opening a film to reviewing it" note={`People who did each step at least once, ${periodName}.`}>
          <Funnel steps={[
            { label: "Opened a film", n: s.funnel.opened }, { label: "Played a trailer", n: s.funnel.trailer },
            { label: "Shortlisted a film", n: s.funnel.shortlisted }, { label: "Marked a film as seen", n: s.funnel.seen },
            { label: "Rated a film", n: s.funnel.rated }, { label: "Posted a review", n: s.funnel.reviewed },
          ]} />
        </Panel>
      </div>
    </>
  );

  const filmsTab = (
    <>
      <Panel title="All films" note="Buzz combines reach, Must see and Maybe picks, trailer plays, reviews and ratings, relative to the busiest film (100). Shortlist rate: share of people who opened the film and then shortlisted it."
        right={<div className="admin-actions">
          <input className="admin-input" placeholder="Filter by title, section, language…" value={filter} onChange={(ev) => setFilter(ev.target.value)} />
          <select className="admin-input" value={sort} onChange={(ev) => setSort(ev.target.value as typeof sort)} aria-label="Sort by">{SORTS.map((x) => <option key={x.key} value={x.key}>Sort: {x.label}</option>)}</select>
        </div>}>
        <div className="tablewrap">
          <table className="admin-table">
            <thead><tr><th>Film</th><th>Buzz</th><th>Views</th><th>People</th><th>Must see</th><th>Maybe</th><th>Seen</th><th>Not int.</th><th>Trailer</th><th>Audience ★</th><th>Reviews</th><th>Shortlist rate</th></tr></thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.slug}>
                  <td><FilmLink slug={f.slug} title={f.title} /><small>{f.section}</small>{f.tags && <small className="tagline">{f.tags}</small>}</td>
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
      </Panel>

      <div className="grid3">
        <Panel title="Rising today" note="Views in the last 24 hours compared with the day before.">
          <BarList rows={rising.map((f) => ({ label: f.title, v: f.delta, href: `/film/${f.slug}/`, extra: `${f.views24} views today, ${f.viewsPrev24} the day before` }))} value={(v) => `+${fmt(v)}`} />
        </Panel>
        <Panel title={s.scheduleKnown ? "Demand per screening" : "Most wanted"} note={s.scheduleKnown ? "Shortlists for each listed screening. High numbers may need an extra show." : "Shortlisted the most. Once the schedule is added, this shows demand per screening."}>
          <BarList rows={s.demand.map((d) => ({ label: d.title, v: d.perScreening ?? d.must + d.maybe, href: `/film/${d.slug}/`,
            extra: `${d.must} must see, ${d.maybe} maybe${d.screenings ? `, ${d.screenings} screening${d.screenings === 1 ? "" : "s"}` : ""}${d.seen ? `, ${d.seen} seen` : ""}` }))}
            value={(v) => (s.scheduleKnown ? fmt(v, 1) : fmt(v))} />
        </Panel>
        <Panel title="Most marked not interested">
          <BarList rows={skipped.map((f) => ({ label: f.title, v: f.skip, href: `/film/${f.slug}/`, extra: f.viewers ? `${pct(f.skip / f.viewers)} of people who opened it` : undefined }))} color="var(--neg)" />
        </Panel>
      </div>

      <div className="grid2">
        <Panel title="Festival audience vs critics" note="Each dot is a film with 2+ ratings in the app. App stars × 2 against the IMDb, Letterboxd and MUBI average (out of 10).">
          <Scatter points={s.scatter.map((p) => ({ id: p.slug, label: p.title, x: p.critics, y: p.audience, n: p.ratings }))} xLabel="Online critics and audiences" yLabel="IFFK app audience" min={2} max={10} />
        </Panel>
        <Panel title="Hidden gems" note="Rated highly but opened by fewer people than most films. Worth promoting.">
          <BarList rows={s.gems.map((g) => ({ label: g.title, v: g.audience != null ? g.audience * 2 : g.critics ?? 0, href: `/film/${g.slug}/`,
            extra: `${g.audience != null ? `app audience ${fmt(g.audience, 1)}★ from ${g.ratings}` : `critics ${fmt(g.critics, 1)}/10`}, opened by ${fmt(g.viewers)}${g.section ? `, ${g.section}` : ""}` }))}
            value={(v) => `${fmt(v, 1)}/10`} max={10} />
        </Panel>
      </div>

      <div className="grid2">
        <Panel title="Most divided audience" note="Films that some people loved (4–5★) and others disliked (1–2★), widest split first. 3+ ratings.">
          {!s.polarizing.length ? <p className="note empty-chart">No film has split the audience yet. A film appears here once someone loved it and someone else disliked it.</p> : (
            <ul className="barlist">
              {s.polarizing.map((p) => (
                <li key={p.slug}>
                  <div className="bl-top"><FilmLink slug={p.slug} title={p.title} /><b>{fmt(p.avg, 1)} ★</b></div>
                  <ToneBar positive={p.loved} mixed={p.n - p.loved - p.disliked} negative={p.disliked} />
                  <small>{p.loved} loved it (4–5★), {p.disliked} disliked it (1–2★), {p.n} ratings</small>
                </li>
              ))}
            </ul>
          )}
          {s.polarizing.length > 0 && <Legend items={[{ label: "Loved", color: TONE.positive }, { label: "In between", color: TONE.mixed }, { label: "Disliked", color: TONE.negative }]} />}
        </Panel>
        <Panel title="Often shortlisted together" note="Pairs of films on the same people’s shortlists. Lift above 1 means more often than chance: good for programming and recommendations.">
          {!s.together.length ? <p className="note empty-chart">Appears once people shortlist several films.</p> : (
            <ul className="pairs">
              {s.together.map((p) => (
                <li key={p.a + p.b}><span><FilmLink slug={p.a} title={p.aTitle} /> <em>+</em> <FilmLink slug={p.b} title={p.bTitle} /></span><b>{p.n} people</b><small>lift {fmt(p.lift, 1)}</small></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );

  const usage = s.usage;
  const audienceTab = (
    <>
      <div className="kpis">
        <Kpi label="Came back another day" value={pct(e.people ? e.returning / e.people : null)} sub={`${fmt(e.returning)} of ${fmt(e.people)} people, ${periodName}`} />
        <Kpi label="Days active per person" value={fmt(e.avgDays, 1)} sub="on average" />
        <Kpi label="Films opened per person" value={fmt(e.avgFilms, 1)} sub="on average" />
        <Kpi label="Installed as an app" value={fmt(o.installed)} sub={o.devices ? `${pct(o.installed / o.devices)} of everyone` : undefined} />
        <Kpi label="Taste profiles" value={fmt(o.tastes)} sub="people who set their taste" />
        <Kpi label="Searches" value={fmt(o.searches)} sub={`${fmt(o.shares)} shares of films and reviews`} />
      </div>
      <div className="grid2">
        <Panel title="How much people explore" note={`Number of films each person opened, ${periodName}.`}>
          <Columns labels={e.depth.map((d) => d.label)} values={e.depth.map((d) => d.n)} name="People" every={1} height={230} />
        </Panel>
        <Panel title="Features people use" note={`Share of active people who used each feature, ${periodName}.`}>
          <BarList max={Math.max(1, e.people)} value={(v) => pct(e.people ? v / e.people : null)}
            rows={[["Searched", usage.searchers], ["Set their taste", usage.tasters], ["Shared a film or review", usage.sharers], ["Saved the programme offline", usage.offline], ["Installed the app", usage.installs]]
              .map(([label, v]) => ({ label: label as string, v: v as number, extra: `${fmt(v as number)} people` }))} />
        </Panel>
      </div>
      <Panel title={`Interest by ${facet}`} note="Film page views, with how many shortlists they turned into."
        right={<div className="seg" style={{ margin: 0 }}>{(["section", "language", "country", "genre"] as const).map((k) => <button key={k} aria-pressed={facet === k} onClick={() => setFacet(k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div>}>
        <Limited key={facet} total={s.facets[facet].length} n={10}>{(lim) => (
          <BarList rows={s.facets[facet].slice(0, lim).map((r) => ({ label: r.value, v: r.views, extra: `${fmt(r.shortlist)} shortlisted (${pct(r.views ? r.shortlist / r.views : null)} of views) across ${r.films} film${r.films === 1 ? "" : "s"}, ${fmt(r.views / r.films, 1)} views per film` }))}
            value={(v) => `${fmt(v)} views`} max={Math.max(1, ...s.facets[facet].map((r) => r.views))} />
        )}</Limited>
      </Panel>
      <div className="grid2">
        <Panel title="What the audience loves and avoids" note={`From ${fmt(o.tastes)} taste profiles.`}
          right={<select className="admin-input" value={tdim} onChange={(ev) => setTdim(ev.target.value)} aria-label="Taste dimension">{(dims.length ? dims : ["genre"]).map((d) => <option key={d} value={d}>{d}</option>)}</select>}>
          <Diverging rows={(s.taste[tdim] ?? []).map((r) => ({ label: r.value, l: r.avoid, r: r.love }))} left="Avoid" right="Love" />
          {Object.keys(s.prefs.era ?? {}).length > 0 && (
            <p className="note" style={{ marginTop: 10 }}>New or classic: {Object.entries(s.prefs.era).map(([k, v]) => `${k} ${v}`).join(", ")}. Longest film they want: {Object.entries(s.prefs.maxRuntime).map(([k, v]) => `${k === "any" ? "any length" : `${k} min`} ${v}`).join(", ")}.</p>
          )}
        </Panel>
        <Panel title="What people search for">
          <BarList rows={s.searches.top.slice(0, 10).map((r) => ({ label: r.q, v: r.n }))} />
          <h3 className="subh">Searches that found nothing</h3>
          <p className="note">Missing films, other spellings, or titles to add as aliases.</p>
          <BarList rows={s.searches.zero.slice(0, 8).map((r) => ({ label: r.q, v: r.n }))} color="var(--neg)" />
        </Panel>
      </div>
      <div className="grid2">
        <Panel title="Popular filters">
          <BarList rows={s.filters.slice(0, 15).map((r) => ({ label: r.val.replace(":", ": "), v: r.n }))} />
        </Panel>
        <Panel title="Sort orders" note="How people sort the programme list.">
          <BarList rows={(s.extra?.sorts ?? []).map((r) => ({ label: r.label, v: r.n, extra: n1(r.people, "person", "people") }))} />
        </Panel>
      </div>
      {s.extra && (() => {
        const x = s.extra, k = (v: string) => x.net.kinds.find((r) => r.val === v);
        const slow = k("slow"), stuck = k("stuck"), off = k("offline");
        return (
          <>
            <div className="grid2">
              <Panel title="Connection trouble" note={`Taps where the next page was slow to open or the phone was offline, ${periodName}. Spikes point to venues or hours with poor network.`}>
                <div className="kpis" style={{ marginBottom: 10 }}>
                  <Kpi label="Slow page opens" value={fmt(slow?.n ?? 0)} sub={slow ? `${n1(slow.people, "person", "people")}, ${fmt(slow.secs ?? 0, 1)} s on average` : "none"} />
                  <Kpi label="Gave up waiting (12 s+)" value={fmt(stuck?.n ?? 0)} sub={stuck ? n1(stuck.people, "person", "people") : "none"} />
                  <Kpi label="Tapped while offline" value={fmt(off?.n ?? 0)} sub={off ? n1(off.people, "person", "people") : "none"} />
                </div>
                <Columns labels={Array.from({ length: 24 }, (_, h) => `${h}`)} values={Array.from({ length: 24 }, (_, h) => x.net.hourly.find((r) => r.h === h)?.n ?? 0)} name="Slow or offline" every={3} height={160} tipLabel={(i) => `${i}:00–${i + 1}:00`} />
                <BarList rows={x.net.kinds.map((r) => ({ label: NET[r.val] ?? r.val, v: r.n, extra: n1(r.people, "person", "people") }))} />
              </Panel>
              <Panel title="App features" note={`Offline, install, planning, the Home cards and the festival recap, ${periodName}.`}>
                <BarList rows={[
                  ...x.offlineSaves.map((r) => ({ label: r.label === "auto" ? "Saved their list for offline automatically (installed app, Wi‑Fi)" : `Saved for offline (${r.label === "profile" ? "Profile" : r.label === "schedule" ? "Schedule page" : "earlier version"})`, v: r.people, extra: n1(r.n, "save", "saves") })),
                  ...x.installs.map((r) => ({ label: `Install: ${r.label}`, v: r.people, extra: n1(r.n, "time", "times") })),
                  { label: "Picked screenings to attend", v: x.plans.planners ?? 0, extra: "people" },
                  { label: "Marked a seat as reserved", v: x.plans.reservers ?? 0, extra: n1(x.plans.reserved ?? 0, "reservation", "reservations") },
                  { label: "Missed a planned screening", v: x.plans.missers ?? 0, extra: n1(x.plans.missed ?? 0, "screening", "screenings") },
                  { label: "Trusted a reviewer", v: x.trust.people, extra: `${fmt(x.trust.added)} trusts, ${fmt(x.trust.removed)} removed` },
                  { label: "Opened Share your IFFK", v: x.recap?.openers ?? 0, extra: "people" },
                  { label: "Shared or saved a Share your IFFK picture", v: x.recap?.sharers ?? 0, extra: `${n1(x.recap?.shares ?? 0, "picture", "pictures")}${(x.recapKinds ?? []).length ? `: ${(x.recapKinds ?? []).map((k) => `${RECAP_KIND[k.label] ?? k.label} ${fmt(k.n)}`).join(", ")}` : ""}` },
                  ...(() => {
                    const iv = x.invite ?? [], ppl = (k: string) => iv.filter((r) => r.label.startsWith(k)).reduce((a, r) => a + r.people, 0);
                    const shown = ppl("shown"), start = ppl("start");
                    return shown ? [
                      { label: "Newcomers shown “Plan your IFFK with this app”", v: shown, extra: `${fmt(ppl("shown:review"))} from a shared review, ${fmt(ppl("shown:film"))} from a film link` },
                      { label: "Tapped Start on it", v: start, extra: `${pct(start / shown)} of those shown; ${fmt(ppl("close"))} closed it` },
                    ] : [];
                  })(),
                  ...(x.homecards ?? []).map((r) => ({ label: HOMECARD[r.label] ?? `Home card: ${r.label}`, v: r.people, extra: n1(r.n, "tap", "taps") })),
                  ...(x.watched ?? []).map((r) => ({ label: WATCHED[r.label] ?? `Where seen: ${r.label}`, v: r.people, extra: n1(r.n, "film", "films") })),
                  ...(x.note ?? []).map((r) => ({ label: NOTE[r.label] ?? `Developer’s note: ${r.label}`, v: r.people, extra: n1(r.n, "time", "times") })),
                  ...(x.export ?? []).map((r) => ({ label: r.label === "csv" ? "Downloaded their seen films as a spreadsheet" : "Downloaded their seen films as text", v: r.people, extra: n1(r.n, "time", "times") })),
                ]} value={(v) => n1(v, "person", "people")} />
              </Panel>
            </div>
          </>
        );
      })()}
    </>
  );

  const shownReviews = (reviews ?? []).filter((r) => rvFilter === "deleted" ? !!r.deleted_at : !r.deleted_at && (rvFilter === "all" || (rvFilter === "pending" ? r.status === "pending" : r.status === "hidden" || r.reports > 0)));
  const rs = s.reviewStats;
  const reviewsTab = (
    <>
      <div className="kpis">
        <Kpi label="Reviews posted" value={fmt(c.reviews)} cur={c.reviews} prev={c.reviews_prev} series={rvSeries} />
        <Kpi label="Reviewers" value={fmt(o.reviewers)} sub={`${fmt(o.reviews)} reviews in total`} />
        <Kpi label="Average app rating" value={o.avg_rating ? `${fmt(o.avg_rating, 1)} ★` : "–"} sub={`${fmt(ratingsTotal)} ratings`} />
        <Kpi label="Average length" value={rs.avg_len ? `${fmt(rs.avg_len)} chars` : "–"} sub={rs.n ? `${pct(rs.with_tags / rs.n)} use hashtags` : undefined} />
        <Kpi label="Waiting for approval" value={fmt(o.pending)} sub={`${o.flagged ? `${fmt(o.flagged)} hidden or reported` : "nothing flagged"}, ${fmt(o.edited_reviews)} edited, ${fmt(o.deleted_reviews)} deleted`} />
        <Kpi label="People using hashtags" value={fmt(o.taggers)} sub={`${fmt(s.tags.top.reduce((n, x) => n + x.n, 0))} tags`} />
      </div>
      <div className="grid2">
        <Panel title="Reviews per day">
          <Columns labels={labels} values={rvSeries} name="Reviews" tipLabel={(i) => dayLabel(dayKeys[i])} />
        </Panel>
        <Panel title="How people rate films" note="All ratings in the app, including people who didn’t write a review.">
          <BarList rows={[5, 4, 3, 2, 1].map((st) => { const n = s.ratingDist.find((r) => r.stars === st)?.n ?? 0; return { label: "★".repeat(st), v: n, extra: ratingsTotal ? pct(n / ratingsTotal) : undefined }; })} />
        </Panel>
      </div>
      <div className="grid2">
        <Panel title="What people say" note="Suggested hashtags in reviews and private notes, one per person per film. Coloured by the rating they go with.">
          <BarList rows={s.tags.top.slice(0, 14).map((x) => ({ label: `#${x.tag}`, v: x.n, color: TONE[x.tone], extra: `${x.tone}, on ${x.films} film${x.films === 1 ? "" : "s"}${x.avgStars ? `, average ${fmt(x.avgStars, 1)} ★` : ""}` }))} />
          {s.tags.top.length > 0 && <Legend items={[{ label: "Positive", color: TONE.positive }, { label: "Mixed", color: TONE.mixed }, { label: "Negative", color: TONE.negative }]} />}
        </Panel>
        <Panel title="Most talked-about films" note="Hashtags per film, split into positive, mixed and negative.">
          {!s.tags.films.length ? <p className="note empty-chart">Nothing yet.</p> : (
            <ul className="barlist">
              {s.tags.films.slice(0, 12).map((f) => (
                <li key={f.slug}>
                  <div className="bl-top"><FilmLink slug={f.slug} title={f.title} /><b>{f.total}</b></div>
                  <ToneBar positive={f.positive} mixed={f.mixed} negative={f.negative} />
                  <small>{f.top.map((x) => `#${x.tag} ${x.n}`).join("  ")}</small>
                </li>
              ))}
            </ul>
          )}
          {s.tags.films.length > 0 && <Legend items={[{ label: "Positive", color: TONE.positive }, { label: "Mixed", color: TONE.mixed }, { label: "Negative", color: TONE.negative }]} />}
        </Panel>
      </div>
      {s.reviewShares && (() => {
        const r = s.reviewShares, x = s.extra;
        return (
          <>
            <h2 style={{ fontFamily: "var(--serif)", fontSize: 21, fontWeight: 400, margin: "28px 0 10px" }}>Review sharing</h2>
            <div className="kpis">
              <Kpi label="Review cards shared" value={fmt(r.shared)} sub={`by ${n1(r.sharers, "person", "people")}; ${fmt(r.own)} own reviews, ${fmt(r.other)} other people’s`} />
              <Kpi label="Share sheet opened" value={fmt(r.opened)} sub={r.opened ? `${pct(Math.min(1, r.shared / r.opened))} went on to share, save or copy; ${fmt(r.cancelled)} cancelled` : "nobody yet"} />
              <Kpi label="Opened a shared review link" value={fmt(r.arrivals.opens)} sub={`${n1(r.arrivals.people, "person", "people")}, ${fmt(r.arrivals.new_people)} of them new to the app`} />
              <Kpi label="Review likes" value={fmt(x?.likes.likes ?? 0)} sub={`from ${n1(x?.likes.likers ?? 0, "person", "people")}, ${periodName}`} />
            </div>
            <div className="grid2">
              <Panel title="How reviews get shared" note={`Each share, save or copy of a review picture, ${periodName}.`}>
                <BarList rows={r.actions.map((a) => ({ label: SHARE_ACTION[a.label] ?? a.label, v: a.n }))} />
                <h3 className="subh">Shape</h3>
                <BarList rows={r.shapes.map((a) => ({ label: SHAPE[a.label] ?? a.label, v: a.n }))} />
              </Panel>
              <Panel title="Looks people pick" note="Style of the shared pictures, and how many carried the reviewer’s photo.">
                <BarList rows={r.styles.map((a) => ({ label: STYLE_NAME[a.label] ?? a.label, v: a.n }))} />
                <h3 className="subh">Photo on the picture</h3>
                <BarList rows={r.photo.map((a) => ({ label: a.label === "photo" ? "With the reviewer’s photo" : "Without a photo", v: a.n }))} />
              </Panel>
            </div>
            <Panel title="Most shared reviews" note="Shares, saves and copies of each review’s picture, and how many people opened its link.">
              {!r.top.length ? <p className="note empty-chart">No review has been shared yet.</p> : (
                <div className="tablewrap">
                  <table className="admin-table">
                    <thead><tr><th>Review</th><th>Film</th><th>★</th><th>Shared</th><th>By</th><th>Link opened by</th><th>Likes</th></tr></thead>
                    <tbody>
                      {r.top.map((t) => (
                        <tr key={t.id}>
                          <td><b>{t.name}</b><br /><small>{t.body}{t.body.length >= 160 ? "…" : ""}</small></td>
                          <td><a href={`/film/${t.slug}/#review-${t.id}`} target="_blank" rel="noreferrer">{titleOf(t.slug)}</a></td>
                          <td>{fmtStars(t.stars)}</td><td>{fmt(t.shares)}</td>
                          <td>{t.sharers ? `${fmt(t.sharers)} ${t.sharers === 1 ? "person" : "people"}${t.by_author ? ", incl. the author" : ""}` : "–"}</td>
                          <td>{t.openers ? `${fmt(t.openers)} ${t.openers === 1 ? "person" : "people"}` : "–"}</td><td>{fmt(t.likes)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
            {x && x.likes.top.length > 0 && (
              <Panel title="Most liked reviews">
                <BarList rows={x.likes.top.map((t) => ({ label: `${t.name} on ${titleOf(t.slug)}`, v: t.likes, href: `/film/${t.slug}/#review-${t.id}`, extra: t.body }))} value={(v) => `♥ ${fmt(v)}`} />
              </Panel>
            )}
          </>
        );
      })()}
      <Panel title="Reviewers" note="One name per Google account (or per phone, if Google sign-in is off). “Shares a phone” means other reviewers posted from, or signed in on, the same phone: a strong sign of fake accounts. “Shares a network” is normal on festival Wi-Fi and only worth a look together with other signs.">
        {!s.reviewers.length ? <p className="note empty-chart">No reviewers yet.</p> : (
          <div className="tablewrap">
            <table className="admin-table">
              <thead><tr><th>Name</th><th>ID</th><th>Verified</th><th>Reviews</th><th>Average ★</th><th>Hidden</th><th>Shares a phone</th><th>Shares a network</th><th>Name changed</th><th>Last review</th><th></th></tr></thead>
              <tbody>
                {s.reviewers.slice(0, revLimit).map((r) => (
                  <tr key={r.who}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <td>{r.photo && r.rid ? <img src={`/api/avatar/?id=${r.rid}&v=${r.photo}`} alt="" width={24} height={24} style={{ borderRadius: "50%", verticalAlign: "middle", marginRight: 6 }} /> : null}{r.name}</td><td><code>{r.who}</code></td><td>{r.verified ? (r.email ?? "Google") : "Phone only"}</td><td>{fmt(r.reviews)}</td><td>{fmt(r.avg, 1)}</td><td>{fmt(r.hidden)}</td>
                    <td className={r.samePhone ? "flag" : undefined}>{r.samePhone ? `with ${r.samePhone}` : "–"}</td><td>{r.sameNetwork ? `with ${r.sameNetwork}` : "–"}</td>
                    <td>{r.renamed ? "Yes" : "No"}</td>
                    <td>{new Date(r.last).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td>
                    <td><span className="admin-actions">
                      <button className="chip press" onClick={() => { const n = prompt(`New name for ${r.name}:`, r.name); if (n) act({ action: "rename", who: r.who_full, name: n }); }}>Rename</button>
                      {r.photo && <button className="chip press" onClick={() => { if (confirm(`Remove ${r.name}'s profile photo?`)) act({ action: "removePhoto", who: r.who_full }); }}>Remove photo</button>}
                      <button className="chip press" onClick={() => ban("author", { who: r.who_full }, r.name)}>Ban</button>
                    </span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {s.reviewers.length > 15 && <button className="linkbtn more" onClick={() => setRevLimit(revLimit > 15 ? 15 : s.reviewers.length)}>{revLimit > 15 ? "Show fewer" : `Show all ${s.reviewers.length}`}</button>}
      </Panel>
      <Panel title="Moderation" note={`${(reviews?.length ?? 0) - deletedCount} reviews, ${deletedCount} deleted. Waiting for approval first, then reported ones. Deleting is never permanent: deleted reviews are kept with their edit history and can be restored.`}
        right={<div className="seg" style={{ margin: 0 }}>{([["all", "All"], ["pending", `Waiting${pending ? ` (${pending})` : ""}`], ["flagged", "Hidden or reported"], ["deleted", `Deleted${deletedCount ? ` (${deletedCount})` : ""}`]] as const).map(([k, l]) => <button key={k} aria-pressed={rvFilter === k} onClick={() => { setRvFilter(k); setRvLimit(20); }}>{l}</button>)}</div>}>
        {!shownReviews.length && <p className="note empty-chart">Nothing here.</p>}
        {shownReviews.slice(0, rvLimit).map((r) => (
          <article key={r.id} className={`areview mod ${r.status === "hidden" || r.deleted_at ? "hidden" : ""} ${r.status === "pending" && !r.deleted_at ? "pending" : ""}`}>
            <header>
              <b>{r.name} <code className="who">{r.who}{r.verified ? " ✓ Google" : ""}</code> <span className="stars">{fmtStars(r.stars)}★</span></b>
              <small><FilmLink slug={r.slug} title={s.films.find((f) => f.slug === r.slug)?.title ?? r.slug} />, {new Date(r.ts).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</small>
            </header>
            <p>{r.body}</p>
            {r.versions.length > 0 && (
              <details className="versions">
                <summary>Edited {r.edited_at ? new Date(r.edited_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : ""}: show the earlier version{r.versions.length > 1 ? "s" : ""}</summary>
                {r.versions.map((v) => (
                  <blockquote key={v.version}><span className="stars">{fmtStars(v.stars)}★</span> {v.body}<small>Written {new Date(v.written).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} as {v.name}</small></blockquote>
                ))}
              </details>
            )}
            <footer>
              <small className={`status-${r.deleted_at ? "deleted" : r.status}`}>
                {r.deleted_at ? `Deleted by ${r.deleted_by === "admin" ? "you" : "the reviewer"} ${new Date(r.deleted_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : r.status === "visible" ? "Visible" : r.status === "pending" ? "Waiting for approval" : "Hidden"}
                {r.reports ? `, reported ${r.reports}×` : ""}
              </small>
              {r.deleted_at ? (
                <span className="admin-actions">
                  <button className="chip press" onClick={() => confirm(r.deleted_by === "admin" ? "Restore this review? It becomes visible again." : "Restore a review the reviewer deleted? It becomes visible again under their name.") && moderate(r.id, { restore: true })}>Restore</button>
                </span>
              ) : (
              <span className="admin-actions">
                {r.status === "pending" && <button className="chip press primary" onClick={() => moderate(r.id, { status: "visible" })}>Approve</button>}
                {r.status === "visible" ? <button className="chip press" onClick={() => moderate(r.id, { status: "hidden" })}>Hide</button> : r.status === "hidden" ? <button className="chip press" onClick={() => moderate(r.id, { status: "visible" })}>Show</button> : null}
                <button className="chip press" onClick={() => ban("author", { reviewId: r.id }, r.name)}>Ban person</button>
                <button className="chip press" onClick={() => ban("device", { reviewId: r.id }, r.name)}>Ban phone</button>
                <button className="chip press" onClick={() => ban("ip", { reviewId: r.id }, r.name)}>Ban network</button>
                <button className="chip press" onClick={() => confirm("Delete this review? It disappears from the app but is kept here, and you can restore it.") && moderate(r.id, { delete: true })}>Delete</button>
              </span>
              )}
            </footer>
          </article>
        ))}
        {shownReviews.length > rvLimit && <button className="linkbtn more" onClick={() => setRvLimit(rvLimit + 25)}>Show 25 more ({shownReviews.length - rvLimit} left)</button>}
      </Panel>
    </>
  );

  const dataTab = (
    <>
      <Safety H={H} onChange={load} />
      <Panel title="Export for later" note={`CSV files you can open in a spreadsheet or keep for next year’s planning. “All events” covers the period picked at the top (${periodName}), the latest 35,000 rows (a function response on Vercel is limited to about 4.5 MB; pick a shorter period for complete days).`}>
        <div className="admin-actions" style={{ marginTop: 6, flexWrap: "wrap" }}>
          {[["events", "All events"], ["picks", "Shortlists and ratings"], ["reviews", "Reviews"], ["tastes", "Taste profiles"], ["reviewers", "Reviewers"], ["tags", "Hashtags"], ["versions", "Review edit history"], ["accounts", "Google accounts"], ["devices", "Devices"], ["feedback", "Feedback"]].map(([k, l]) => (
            <button key={k} className="chip press" onClick={() => exportCsv(k)}>{l} (CSV)</button>
          ))}
        </div>
      </Panel>
    </>
  );

  return (
    <div className="admin">
      <header className="admin-top">
        <div className="admin-head">
          <div>
            <h1>IFFK 2026 insights</h1>
            <p className="note">Updated {new Date(s.generated).toLocaleString("en-IN", { timeStyle: "short", dateStyle: "medium" })}. Usage compared with the previous {s.days >= 365 ? "period" : s.days === 1 ? "24 hours" : `${s.days} days`}.</p>
          </div>
          <div className="admin-actions">
            <div className="seg" style={{ margin: 0 }} role="group" aria-label="Period">
              {[1, 7, 30, 365].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d === 1 ? "24 hours" : d === 365 ? "All" : `${d} days`}</button>)}
            </div>
            <button className="chip press" onClick={load} disabled={busy}>{busy ? "Refreshing…" : "Refresh"}</button>
            <button className="chip press" onClick={onLogout}>Lock</button>
          </div>
        </div>
        <nav className="admin-tabs" role="tablist">
          {TABS.map((x) => (
            <button key={x} role="tab" aria-selected={tab === x} onClick={() => setTab(x)}>
              {x}{x === "Reviews" && pending > 0 && <span className="badge">{pending}</span>}{x === "Feedback" && (fb?.counts.new ?? 0) > 0 && <span className="badge">{fb!.counts.new}</span>}
            </button>
          ))}
        </nav>
      </header>
      <div className={busy ? "admin-body busy" : "admin-body"}>
        {tab === "Overview" && overview}
        {tab === "People" && <PeopleTab days={days} H={H} periodName={periodName} />}
        {tab === "Films" && filmsTab}
        {tab === "Audience" && audienceTab}
        {tab === "Reviews" && reviewsTab}
        {tab === "Feedback" && <FeedbackTab data={fb} H={H} onChange={load} />}
        {tab === "Winners" && <Panel title="IFFK 2026 winners" note="What Home shows under “IFFK 2026 winners”."><WinnersTab H={H} /></Panel>}
        {tab === "Posts" && <PostsTab stats={s} />}
        {tab === "Safety & data" && dataTab}
      </div>
    </div>
  );
}

/* ---------------- feedback from the profile page ---------------- */
type FeedbackRow = { id: string; ts: string; kind: "idea" | "problem" | "love" | "note"; body: string; contact: string | null; status: "new" | "read" | "done"; ua: string | null; signed_in: boolean; account_email: string | null; who: string;
  reply: string | null; reply_at: string | null; reply_seen: string | null; can_reply: boolean;
  /** the conversation after the first reply: more from you (team) and their answers (user) */
  thread?: { id: string; w: "team" | "user"; b: string; t: string }[]; thread_at?: string | null };

/**
 * Reply in the app: the sender sees it under the heart at the top of the app, even without an email, and can answer;
 * their answers come back here (and bring the message back to the top, marked new). Reply again to keep talking.
 */
function ReplyBox({ f, send }: { f: FeedbackRow; send: (body: object) => Promise<void> }) {
  const [mode, setMode] = useState<"" | "first" | "edit" | "more">("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const stamp = (t: string) => new Date(t).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  if (!f.can_reply) return null;
  const go = async (body: object) => { setBusy(true); await send(body); setBusy(false); setMode(""); setText(""); };
  const open = (m: "first" | "edit" | "more") => { setMode(m); setText(m === "edit" ? f.reply ?? "" : ""); };
  const thread = f.thread ?? [];
  return (
    <div className="fbreply">
      {f.reply && (
        <div className="fbthread">
          <div className="fbreply-sent">
            <small>You, in the app, {stamp(f.reply_at!)}{mode !== "edit" && <> · <button className="linkbtn" onClick={() => open("edit")}>Edit</button> · <button className="linkbtn" onClick={() => confirm("Take this reply back? They won’t see it, or anything after it, any more.") && go({ id: f.id, reply: "" })}>Take back</button></>}</small>
            {mode !== "edit" && <p style={{ whiteSpace: "pre-wrap" }}>{f.reply}</p>}
          </div>
          {thread.map((m) => (
            <div key={m.id} className={m.w === "team" ? "fbreply-sent" : "fbreply-theirs"}>
              <small>{m.w === "team" ? "You" : "Their answer"}, {stamp(m.t)}{m.w === "team" && <> · <button className="linkbtn" onClick={() => confirm("Take this message back?") && go({ id: f.id, drop: m.id })}>Take back</button></>}</small>
              <p style={{ whiteSpace: "pre-wrap" }}>{m.b}</p>
            </div>
          ))}
          <small className="note">{f.reply_seen ? `Read ${stamp(f.reply_seen)}` : "Your latest isn’t read yet"}</small>
        </div>
      )}
      {mode ? (
        <>
          <textarea className="notes" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Shown to them under the heart at the top of the app" autoFocus />
          <span className="admin-actions">
            <button className="chip press primary" disabled={busy || !text.trim()} onClick={() => go({ id: f.id, reply: text, more: mode === "more" })}>{busy ? "Sending…" : mode === "edit" ? "Update reply" : "Send"}</button>
            <button className="chip press" onClick={() => setMode("")}>Cancel</button>
          </span>
        </>
      ) : <button className="chip press" onClick={() => open(f.reply ? "more" : "first")}>{f.reply ? "Reply again" : "Reply in app"}</button>}
    </div>
  );
}
type FeedbackData = { feedback: FeedbackRow[]; counts: { total: number; new: number; love: number; idea: number; problem: number; note?: number; replied?: number; reply_read?: number } };
const FB_KIND = { idea: "Suggestion", problem: "Problem", love: "Love", note: "Reply to the note" } as const;

function device(ua: string | null) {
  if (!ua) return null;
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : null;
  const br = /Edg\//.test(ua) ? "Edge" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : null;
  return [br, os].filter(Boolean).join(" on ") || null;
}

function FeedbackTab({ data, H, onChange }: { data: FeedbackData | null; H: Record<string, string>; onChange: () => void }) {
  const [show, setShow] = useState<"open" | "idea" | "problem" | "love" | "note" | "done">("open");
  const [limit, setLimit] = useState(30);
  if (!data) return <p className="note empty-chart">Loading feedback…</p>;
  const set = async (body: object) => {
    await fetch("/api/admin/feedback/", { method: "POST", headers: { ...H, "content-type": "application/json" }, body: JSON.stringify(body) });
    onChange();
  };
  const c = data.counts;
  const rows = data.feedback.filter((f) => show === "done" ? f.status === "done" : f.status !== "done" && (show === "open" || f.kind === show));
  const tabs = [["open", `Open (${data.feedback.filter((f) => f.status !== "done").length})`], ["idea", `Suggestions (${c.idea})`], ["problem", `Problems (${c.problem})`], ["love", `Love (${c.love})`], ["note", `Note replies (${c.note ?? 0})`], ["done", "Done"]] as const;
  return (
    <>
      <div className="kpis">
        <Kpi label="Messages" value={fmt(c.total)} sub={c.new ? `${fmt(c.new)} new` : "All read"} />
        <Kpi label="Suggestions" value={fmt(c.idea)} />
        <Kpi label="Problems reported" value={fmt(c.problem)} />
        <Kpi label="Love sent" value={`♥ ${fmt(c.love)}`} />
        <Kpi label="Replied in app" value={fmt(c.replied ?? 0)} sub={c.replied ? `${fmt(c.reply_read ?? 0)} read` : "Reply from any message"} />
      </div>
      <Panel title="Feedback" note="Sent from the Feedback section of the profile page. Only you see it. Emails are what people chose to leave for a reply; signed-in people show their Google account too. Reply in app shows your answer to them under the heart at the top of the app (it can take a few minutes to reach them), with or without an email."
        right={<div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {c.new > 0 && <button className="chip press" onClick={() => set({ all: "read" })}>Mark all read</button>}
          <div className="seg" style={{ margin: 0 }}>{tabs.map(([k, l]) => <button key={k} aria-pressed={show === k} onClick={() => { setShow(k); setLimit(30); }}>{l}</button>)}</div>
        </div>}>
        {!rows.length && <p className="note empty-chart">{data.feedback.length ? "Nothing here." : "No feedback yet. It appears here as soon as someone sends some."}</p>}
        {rows.slice(0, limit).map((f) => (
          <article key={f.id} className={`areview mod fbrow ${f.kind}${f.status === "new" ? " pending" : ""}`}>
            <header>
              <b><span className={`fbkind ${f.kind}`}>{f.kind === "love" ? "♥ " : ""}{FB_KIND[f.kind]}</span>{f.status === "new" && <span className="fbnew">New</span>}</b>
              <small>{new Date(f.ts).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}{device(f.ua) ? `, ${device(f.ua)}` : ""}</small>
            </header>
            {f.body ? <p style={{ whiteSpace: "pre-wrap" }}>{f.body}</p> : <p className="note">No message, just love.</p>}
            <ReplyBox key={`${f.id}:${f.reply_at ?? ""}:${f.thread?.length ?? 0}`} f={f} send={set} />
            <footer>
              <small>
                {f.contact ? <>Reply to <a href={`mailto:${encodeURIComponent(f.contact).replace("%40", "@")}?subject=${encodeURIComponent("Your feedback on the IFFK 2026 planner")}`}>{f.contact}</a></> : "No email left"}
                {f.signed_in ? `, signed in${f.account_email && f.account_email !== f.contact ? ` as ${f.account_email}` : ""}` : ""}
                , <code className="who">{f.who}</code>
              </small>
              <span className="admin-actions">
                {f.status === "new" && <button className="chip press" onClick={() => set({ id: f.id, status: "read" })}>Mark read</button>}
                {f.status !== "done" ? <button className="chip press primary" onClick={() => set({ id: f.id, status: "done" })}>Done</button>
                  : <button className="chip press" onClick={() => set({ id: f.id, status: "read" })}>Reopen</button>}
                <button className="chip press" onClick={() => confirm("Delete this message? It disappears from this list (kept in the database).") && set({ id: f.id, status: "deleted" })}>Delete</button>
              </span>
            </footer>
          </article>
        ))}
        {rows.length > limit && <button className="linkbtn more" onClick={() => setLimit(limit + 50)}>Show more ({rows.length - limit} left)</button>}
      </Panel>
    </>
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

/** The insights page. Served only at the secret address set in ADMIN_PATH (see app/[hidden]/page.tsx). */
export default function AdminPage() {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => { try { setKey(sessionStorage.getItem(KEY)); } catch {} }, []);
  const logout = useCallback(() => { try { sessionStorage.removeItem(KEY); } catch {} setKey(null); }, []);
  return <main className="adminpage">{key ? <Dashboard adminKey={key} onLogout={logout} /> : <Gate onKey={setKey} />}</main>;
}
