"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BarList, Columns, Kpi, fmt, pct } from "./charts";
import { fmtStars } from "@/lib/stars";
import { SITE_URL } from "@/lib/site";

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, "");

/* ---------------- types (match /api/admin/users) ---------------- */
type Seg = { people: number; devices: number; avgFilms: number; avgDays: number; avgShortlist: number; taste: number; shortlisted: number; rated: number; reviewed: number; planned: number; returning: number; installed: number; trailer: number };
type Count = { label: string; n: number };
type Screening = { id: string; slug: string; title: string; when: string; venue: string; start: string };
type Person = {
  id: string; signed: boolean; devices: number; installed: boolean; isNew: boolean; firstSeen: string; lastSeen: string; lastActive: string | null;
  views: number; films: number; filmsAll: number; trailers: number; searches: number; shares: number; days: number; daysAll: number;
  must: number; maybe: number; seen: number; skip: number; rated: number; reviews: number;
  taste: boolean; tasteLoves: number; tasteAvoids: number; tasteTop: string[];
  name: string | null; email: string | null; platform: string | null; browser: string | null; source: string | null; pages: string[]; plans: number; lastAny: string | null;
  signedOut: string | null; sharingOff: string | null; devicesOff: number;
};
type Left = { signedOut: number; sharingOff: number; both: number; inPeriod: number; since: string | null };
type UsersData = {
  days: number;
  counts: Record<"devices" | "active_devices" | "new_devices" | "devices_with_events" | "devices_no_events" | "accounts" | "signed_devices" | "people" | "peopleActive" | "peopleNew" | "signedActive" | "multiDevice", number>;
  segments: Record<"signedIn" | "anonymous" | "withTaste" | "noTaste" | "all", Seg>;
  dists: Record<"shortlist" | "films" | "days", { label: string; n: number }[]>;
  taste: { people: number; avgDims: number; love: { dim: string; value: string; n: number }[]; avoid: { dim: string; value: string; n: number }[] };
  cohorts: { day: string; people: number; came_back: number; after_week: number }[];
  people: Person[]; peopleTotal: number; left?: Left;
  sources: Count[]; platforms: Count[]; browsers: Count[]; features: Count[]; trackedPeople: number;
  trackingSince: { pages: string | null; sources: string | null };
  plans: { people: number; avg: number; top: (Screening & { n: number })[] };
  activeNow: { day: number; week: number };
};
type Detail = {
  id: string; signed: boolean; name: string | null; email: string | null; reviewerName: string | null; accountSince: string | null; signedOut: string | null;
  devices: { n: number; firstSeen: string; lastSeen: string; installed: boolean; platform: string | null; browser: string | null; source: string | null; sharingOff: string | null }[];
  planned: Screening[];
  reviews: { slug: string; title: string; stars: number; body: string; status: string; ts: string }[];
  taste: { set: boolean; loves: { dim: string; v: string }[]; avoids: { dim: string; v: string }[]; era: string; maxRuntime: number | null; warnings: string[]; updated: string } | null;
  picks: { slug: string; title: string; pick: string; stars: number | null; updated: string }[];
  timeline: { ts: string; type: string; slug: string | null; title: string | null; val: string | null; num: number | null; device: number; screening: Omit<Screening, "id"> | null }[];
};

function Card({ id, title, note, right, children }: { id?: string; title: string; note?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card" id={id}>
      <div className="card-head"><div><h2>{title}</h2>{note && <p className="note">{note}</p>}</div>{right}</div>
      {children}
    </section>
  );
}

const when = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "–");
const dayOf = (d: string) => new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const PICK: Record<string, string> = { must: "Must see", maybe: "Maybe", seen: "Seen", skip: "Not interested", none: "Removed from list" };
const DIM: Record<string, string> = { language: "Language", genre: "Genre", country: "Country", region: "Region", director: "Director", actor: "Actor", studio: "Studio", circuit: "Festival", section: "Section" };

const FILTERS = [["all", "Everyone"], ["signed", "Signed in"], ["anon", "Not signed in"], ["left", "Signed out or stopped sharing"], ["signedout", "Signed out"], ["sharingoff", "Stopped sharing"], ["taste", "Taste set"], ["notaste", "No taste"], ["listed", "Has a shortlist"], ["planned", "Picked screenings"], ["installed", "Installed the app"], ["new", "New this period"]] as const;
type FilterKey = (typeof FILTERS)[number][0];
const SORTS = [["activity", "Most active"], ["films", "Films opened"], ["shortlist", "Shortlist size"], ["plans", "Screenings picked"], ["days", "Days active"], ["recent", "Last active"], ["first", "First seen"]] as const;
type SortKey = (typeof SORTS)[number][0];

export function PeopleTab({ days, H, periodName }: { days: number; H: Record<string, string>; periodName: string }) {
  const [d, setD] = useState<UsersData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [sort, setSort] = useState<SortKey>("activity");
  const [find, setFind] = useState("");
  const [limit, setLimit] = useState(40);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setErr(null);
    fetch(`/api/admin/users/?days=${days}`, { headers: H }).then(async (r) => {
      if (!live) return;
      if (!r.ok) return setErr("Couldn’t load people.");
      setD(await r.json());
    }).catch(() => live && setErr("Couldn’t load people."));
    return () => { live = false; };
  }, [days, H]);

  const rows = useMemo(() => {
    if (!d) return [];
    const f = (p: Person) => filter === "all" || (filter === "signed" && p.signed) || (filter === "anon" && !p.signed) || (filter === "taste" && p.taste)
      || (filter === "notaste" && !p.taste) || (filter === "listed" && p.must + p.maybe > 0) || (filter === "planned" && p.plans > 0) || (filter === "installed" && p.installed) || (filter === "new" && p.isNew)
      || (filter === "left" && (!!p.signedOut || p.devicesOff > 0)) || (filter === "signedout" && !!p.signedOut) || (filter === "sharingoff" && p.devicesOff > 0);
    const key = (p: Person) => sort === "films" ? p.films : sort === "shortlist" ? p.must + p.maybe : sort === "plans" ? p.plans : sort === "days" ? p.days
      : sort === "recent" ? Date.parse(p.lastActive ?? p.lastSeen) : sort === "first" ? Date.parse(p.firstSeen) : p.views + 3 * (p.must + p.maybe);
    const needle = find.trim().toLowerCase();
    return d.people.filter(f).filter((p) => !needle || p.id.startsWith(needle) || `${p.name ?? ""} ${p.email ?? ""} ${p.source ?? ""}`.toLowerCase().includes(needle)).sort((a, b) => key(b) - key(a));
  }, [d, filter, sort, find]);

  if (err) return <p className="formerr">{err}</p>;
  if (!d) return <p className="note empty-chart">Loading people…</p>;
  const c = d.counts, S = d.segments, L: Left = d.left ?? { signedOut: 0, sharingOff: 0, both: 0, inPeriod: 0, since: null };
  const share = (n: number, of: number) => (of ? pct(n / of) : "–");

  const compare = (a: Seg, b: Seg, la: string, lb: string) => (
    <div className="tablewrap">
      <table className="admin-table">
        <thead><tr><th></th><th>{la}</th><th>{lb}</th><th>Everyone</th></tr></thead>
        <tbody>
          {([
            ["People", (s: Seg) => fmt(s.people)],
            ["Films opened, on average", (s: Seg) => fmt(s.avgFilms, 1)],
            ["Days active, on average", (s: Seg) => fmt(s.avgDays, 1)],
            ["Films on shortlist, on average", (s: Seg) => fmt(s.avgShortlist, 1)],
            ["Set their taste", (s: Seg) => pct(s.taste)],
            ["Shortlisted at least one film", (s: Seg) => pct(s.shortlisted)],
            ["Played a trailer", (s: Seg) => pct(s.trailer)],
            ["Rated a film", (s: Seg) => pct(s.rated)],
            ["Posted a review", (s: Seg) => pct(s.reviewed)],
            ["Picked a screening to attend", (s: Seg) => pct(s.planned)],
            ["Came back on another day", (s: Seg) => pct(s.returning)],
            ["Installed the app", (s: Seg) => pct(s.installed)],
          ] as [string, (s: Seg) => string][]).map(([label, v]) => <tr key={label}><td>{label}</td><td>{v(a)}</td><td>{v(b)}</td><td>{v(S.all)}</td></tr>)}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <div className="kpis">
        <Kpi label="People active" value={fmt(c.peopleActive)} sub={`${fmt(d.activeNow.day)} today, ${fmt(d.activeNow.week)} in the last 7 days; ${fmt(c.people)} in total`} />
        <Kpi label="New people" value={fmt(c.peopleNew)} sub={`first came in the ${periodName}`} />
        <Kpi label="Signed in" value={fmt(c.signedActive)} sub={`${share(c.signedActive, c.peopleActive)} of active people; ${fmt(c.accounts)} accounts in total`} />
        <Kpi label="Set their taste" value={pct(S.all.taste)} sub={`${fmt(Math.round(S.all.taste * S.all.people))} people`} />
        <Kpi label="Have a shortlist" value={pct(S.all.shortlisted)} sub={`${fmt(S.all.avgShortlist, 1)} films each on average`} />
        <Kpi label="Came back" value={pct(S.all.returning)} sub="used the app on 2 or more days" />
        <Kpi label="Picked screenings" value={fmt(d.plans.people)} sub={d.plans.people ? `${fmt(d.plans.avg, 1)} screenings each on average` : "nobody yet"} />
      </div>

      <Card title="How people are counted" note="Why these numbers can differ from the Overview tab.">
        <ul className="plain">
          <li><b>Visiting again doesn’t count twice.</b> Each phone or browser gets a random ID the first time it opens the app and keeps it, so someone who comes back every day is still one person.</li>
          <li><b>One person on two devices counts twice</b> (say a phone and a laptop), unless they signed in with Google on both. This tab joins every device signed in to the same account into one person; {fmt(c.multiDevice)} {c.multiDevice === 1 ? "person uses" : "people use"} more than one device. The Overview tab counts devices.</li>
          <li><b>Signed-in people</b> show their Google name and email. Everyone else shows a short code (or the reviewer name they chose), as described in the privacy policy.</li>
          <li><b>Clearing browser data, a private window or a second browser</b> starts a new ID, so a few people are counted more than once. People who turned usage sharing off aren’t counted at all.</li>
          <li><b>New can be higher than active</b> on the Overview: {fmt(c.devices_no_events)} {c.devices_no_events === 1 ? "device was" : "devices were"} registered (for example by the one-time catch-up of an older shortlist) without sending usage, so they’re new but have no activity.</li>
          <li><b>Film page views</b> count a film again if the same person reopens it after 30 minutes or reloads the app. The “People” column on the Films tab counts each person once.</li>
        </ul>
      </Card>

      <div className="grid2">
        <Card title="Signed in vs not signed in" note={`People active in the ${periodName}. Signed-in people synced their lists to a Google account.`}>
          {compare(S.signedIn, S.anonymous, "Signed in", "Not signed in")}
        </Card>
        <Card title="Taste set vs not" note="Does setting a taste lead to more planning?">
          {compare(S.withTaste, S.noTaste, "Taste set", "No taste")}
        </Card>
      </div>

      <div className="grid3">
        <Card title="Where people come from" note={<>First visit of people active in the {periodName}. {d.trackingSince.sources ? `Recorded since ${when(d.trackingSince.sources)}.` : "Starts recording with this update."} Tag the links you share, e.g. <code>{SITE_HOST}/?utm_source=onmanorama</code>, to see which outlet sent people.</>}>
          <BarList rows={merge(d.sources.map((x) => ({ label: SOURCE[x.label] ?? x.label, n: x.n }))).map((x) => ({ label: x.label, v: x.n }))} />
        </Card>
        <Card title="Phones and computers" note="The device people used most recently.">
          <BarList rows={d.platforms.map((x) => ({ label: x.label, v: x.n }))} />
          <h3 className="subh">Browser</h3>
          <BarList rows={d.browsers.map((x) => ({ label: x.label, v: x.n }))} color="var(--s2)" />
        </Card>
        <Card title="Which parts they use" note={d.trackedPeople ? `Share of ${fmt(d.trackedPeople)} people who opened each screen${d.trackingSince.pages ? ` (recorded since ${when(d.trackingSince.pages)})` : ""}.` : "Starts recording with this update."}>
          <BarList rows={d.features.map((x) => ({ label: x.label, v: x.n / Math.max(1, d.trackedPeople) }))} value={(v) => pct(v)} max={1} />
        </Card>
      </div>

      <Card title="Screenings people plan to attend" note={`From the Go button on the schedule and film pages. ${fmt(d.plans.people)} ${d.plans.people === 1 ? "person has" : "people have"} picked at least one screening. Signed-in people's picks come from their synced list; others' from this update on.`}>
        <BarList rows={d.plans.top.map((x) => ({ label: x.title, v: x.n, href: `/film/${x.slug}/`, extra: `${x.when}, ${x.venue}` }))} />
      </Card>

      <div className="grid3">
        <Card title="Shortlist size" note="Must see and Maybe films per person.">
          <Columns labels={d.dists.shortlist.map((x) => x.label)} values={d.dists.shortlist.map((x) => x.n)} name="People" />
        </Card>
        <Card title="Films opened" note={`Different films each person opened in the ${periodName}.`}>
          <Columns labels={d.dists.films.map((x) => x.label)} values={d.dists.films.map((x) => x.n)} name="People" color="var(--s2)" />
        </Card>
        <Card title="Days active" note={`Different days each person used the app in the ${periodName}.`}>
          <Columns labels={d.dists.days.map((x) => x.label)} values={d.dists.days.map((x) => x.n)} name="People" />
        </Card>
      </div>

      <div className="grid2">
        <Card title="What people say they love" note={`From ${fmt(d.taste.people)} taste profiles; people pick ${fmt(d.taste.avgDims, 1)} kinds of preference on average.`}>
          <BarList rows={d.taste.love.map((x) => ({ label: x.value, v: x.n, extra: DIM[x.dim] ?? x.dim }))} />
        </Card>
        <Card title="What people want to skip">
          <BarList rows={d.taste.avoid.map((x) => ({ label: x.value, v: x.n, extra: DIM[x.dim] ?? x.dim }))} color="var(--neg)" />
        </Card>
      </div>

      <Card title="Do new people come back?" note="People grouped by the day they first opened the app (India time).">
        <div className="tablewrap">
          <table className="admin-table">
            <thead><tr><th>First day</th><th>New people</th><th>Came back on a later day</th><th>Still using it a week later</th></tr></thead>
            <tbody>
              {[...d.cohorts].reverse().map((x) => (
                <tr key={x.day}><td>{dayOf(x.day + "T12:00:00+05:30")}</td><td>{fmt(x.people)}</td><td>{fmt(x.came_back)} ({share(x.came_back, x.people)})</td><td>{fmt(x.after_week)} ({share(x.after_week, x.people)})</td></tr>
              ))}
              {!d.cohorts.length && <tr><td colSpan={4} className="note">No new people in this period.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Signed out or stopped sharing"
        note={<>People who signed out of Google on every device, or turned off <i>Share usage data</i> in Profile. They stay in Everyone with what they did before; after that, signed-out people show up only by their device, and people who stopped sharing send nothing more. {L.since ? `Stopped sharing is recorded since ${when(L.since)}; anyone who turned it off earlier is recorded the next time they open the app.` : "Stopped sharing is recorded from this update on; anyone who turned it off earlier is recorded the next time they open the app."}</>}>
        <div className="kpis">
          <Kpi label="Signed out" value={fmt(L.signedOut)} sub="Google accounts with no device signed in" />
          <Kpi label="Stopped sharing" value={fmt(L.sharingOff)} sub={L.both ? `${fmt(L.both)} of them also signed out` : "usage sharing off on a device"} />
          <Kpi label={`In the ${periodName}`} value={fmt(L.inPeriod)} sub="signed out or stopped sharing" />
        </div>
        {L.signedOut + L.sharingOff > 0 && <button className="chip press" onClick={() => { setFilter("left"); setLimit(40); document.getElementById("everyone")?.scrollIntoView({ behavior: "smooth" }); }}>Show them in Everyone</button>}
      </Card>

      <Card id="everyone" title="Everyone"
        note={<>Each row is one person. Signed-in people show their Google name and email; others a short code. Open a row for their list, screenings, taste and full history. {d.peopleTotal > d.people.length ? `The ${fmt(d.people.length)} most active of ${fmt(d.peopleTotal)} people are listed.` : ""}</>}
        right={<div className="admin-actions" style={{ flexWrap: "wrap" }}>
          <input className="admin-input" placeholder="Name, email, code or source" value={find} onChange={(e) => setFind(e.target.value)} style={{ width: 210 }} />
          <select className="admin-input" value={filter} onChange={(e) => { setFilter(e.target.value as FilterKey); setLimit(40); }} aria-label="Show">{FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="admin-input" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort by">{SORTS.map(([k, l]) => <option key={k} value={k}>Sort: {l}</option>)}</select>
        </div>}>
        <div className="tablewrap">
          <table className="admin-table people">
            <thead><tr><th>Person</th><th>Films</th><th>Days</th><th>Must see</th><th>Maybe</th><th>Seen</th><th>Not int.</th><th>Rated</th><th>Screenings</th><th>Trailers</th><th>Searches</th><th>Last active</th></tr></thead>
            <tbody>
              {rows.slice(0, limit).map((p) => (
                <PersonRow key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} H={H} />
              ))}
              {!rows.length && <tr><td colSpan={12} className="note">Nobody matches.</td></tr>}
            </tbody>
          </table>
        </div>
        {rows.length > limit && <button className="linkbtn more" onClick={() => setLimit(limit + 60)}>Show more ({rows.length - limit} left)</button>}
      </Card>
    </>
  );
}

function PersonRow({ p, open, onToggle, H }: { p: Person; open: boolean; onToggle: () => void; H: Record<string, string> }) {
  const badges = [p.signedOut ? `Signed out ${when(p.signedOut)}` : p.signed && "Signed in",
    p.devicesOff > 0 && `Stopped sharing ${when(p.sharingOff!)}${p.devices > 1 ? ` (${p.devicesOff} of ${p.devices} devices)` : ""}`, p.devices > 1 && `${p.devices} devices`, p.taste && "Taste set", p.installed && "Installed", p.isNew && "New", p.reviews > 0 && `${p.reviews} review${p.reviews === 1 ? "" : "s"}`].filter(Boolean) as string[];
  return (
    <>
      <tr className={open ? "open" : undefined}>
        <td>
          <button className="personbtn" onClick={onToggle} aria-expanded={open}>
            {p.name ? <b className="pname">{p.name}</b> : <code className="who">{p.id}</code>}<span>{open ? "Hide" : "Open"}</span>
          </button>
          {p.email && <small>{p.email}</small>}
          {badges.length > 0 && <span className="pbadges">{badges.map((b) => <i key={b}>{b}</i>)}</span>}
          <small>{[p.platform && p.browser ? `${p.browser} on ${p.platform}` : p.platform, p.source && `came from ${SOURCE[p.source] ?? p.source}`].filter(Boolean).join(", ")}</small>
          {p.tasteTop.length > 0 && <small>Loves {p.tasteTop.join(", ")}</small>}
        </td>
        <td>{fmt(p.films)}</td><td>{fmt(p.days)}</td><td>{fmt(p.must)}</td><td>{fmt(p.maybe)}</td><td>{fmt(p.seen)}</td><td>{fmt(p.skip)}</td>
        <td>{fmt(p.rated)}</td><td>{fmt(p.plans)}</td><td>{fmt(p.trailers)}</td><td>{fmt(p.searches)}</td><td>{when(p.lastAny ?? p.lastActive ?? p.lastSeen)}</td>
      </tr>
      {open && <tr className="pdetail"><td colSpan={12}><PersonDetail id={p.id} H={H} /></td></tr>}
    </>
  );
}

const SOURCE: Record<string, string> = { direct: "Typed or bookmarked", "home-screen": "Home-screen icon", "com.whatsapp": "WhatsApp", "l.instagram.com": "Instagram", "instagram.com": "Instagram",
  "l.facebook.com": "Facebook", "m.facebook.com": "Facebook", "lm.facebook.com": "Facebook", "t.co": "X (Twitter)", "google.com": "Google search", "google.co.in": "Google search", "com.google.android.gm": "Gmail" };

/** Adds up rows that end up with the same label (l.instagram.com and instagram.com are both Instagram). */
const merge = (rows: Count[]) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.label, (m.get(r.label) ?? 0) + r.n);
  return [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
};

const ACTION: Record<string, string> = { view: "Opened", trailer: "Played the trailer of", pick: "Marked", rate: "Rated", search: "Searched for", filter: "Filtered by", sort: "Sorted by", share: "Shared", offline: "Saved the festival for offline use", install: "Installed the app", page: "Opened", tags: "Tagged", plan: "Picked", arrive: "Arrived from" };
const PAGE: Record<string, string> = { "/": "Home", "/films/": "Programme list", "/browse/": "Browse", "/search/": "Search", "/list/": "My festival", "/schedule/": "Schedule",
  "/taste/": "Your taste", "/profile/": "Profile", "/audience/": "Audience favourites", "/privacy/": "Privacy policy" };

function PersonDetail({ id, H }: { id: string; H: Record<string, string> }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState(false);
  const [limit, setLimit] = useState(60);
  useEffect(() => {
    fetch(`/api/admin/users/?person=${id}`, { headers: H }).then(async (r) => (r.ok ? setD(await r.json()) : setErr(true))).catch(() => setErr(true));
  }, [id, H]);
  if (err) return <p className="formerr">Couldn’t load this person.</p>;
  if (!d) return <p className="note">Loading…</p>;
  const byPick = (k: string) => d.picks.filter((p) => p.pick === k);
  const line = (e: Detail["timeline"][number]) => {
    const film = e.slug ? <Link href={`/film/${e.slug}/`} target="_blank">{e.title}</Link> : null;
    if (e.type === "pick") return <>{ACTION.pick} {film} as <b>{PICK[e.val ?? ""] ?? e.val}</b></>;
    if (e.type === "rate") return <>{ACTION.rate} {film} {e.num ? `★ ${fmtStars(e.num)}` : "(cleared)"}</>;
    if (e.type === "search") return <>{ACTION.search} “{e.val}”{e.num != null ? `, ${e.num} results` : ""}</>;
    if (e.type === "filter" || e.type === "sort") return <>{ACTION[e.type]} {e.val}</>;
    if (e.type === "page") return <>{ACTION.page} <b>{PAGE[e.val ?? ""] ?? e.val}</b></>;
    if (e.type === "arrive") { const [src, med, camp] = (e.val ?? "").split("|"); return <>{ACTION.arrive} <b>{SOURCE[src] ?? src}</b>{med ? `, ${med}` : ""}{camp ? `, ${camp}` : ""}</>; }
    if (e.type === "optout") return <>Turned off usage sharing</>;
    if (e.type === "optin") return <>Turned usage sharing back on</>;
    if (e.type === "reserve") return e.screening ? <>Reserved a seat for the {e.screening.when} screening of {film}</> : <>Unmarked the reservation for {film}</>;
    if (e.type === "missed") return <>Missed the {e.screening?.when ?? ""} screening of {film}</>;
    if (e.type === "rshare") {
      const [who, action, shape, style, ph] = (e.val ?? "").split(":");
      const what = who === "own" ? "their review of" : "someone’s review of";
      const verb: Record<string, string> = { open: "Opened the share sheet for", share: "Shared", save: "Saved the picture of", "save-fallback": "Saved the picture of", link: "Copied the link to", text: "Copied the text of", cancel: "Cancelled sharing" };
      return <>{verb[action] ?? action} {what} {film}{action !== "open" && action !== "cancel" ? ` (${shape}, ${style}${ph === "photo" ? ", with photo" : ""})` : ""}</>;
    }
    if (e.type === "recap") { const [action, shape, style, kind] = (e.val ?? "").split(":"); const what = { festival: "festival recap", ratings: "ratings", film: "rating of one film", shortlist: "must-see list", plan: "day plan" }[(kind ?? "festival").replace("-example", "")] ?? "festival picture"; return <>{action === "open" ? "Opened Share your IFFK" : action === "cancel" ? `Cancelled sharing their ${what}` : `${action === "share" ? "Shared" : "Saved"} their ${what} (${shape}, ${style})`}</>; }
    if (e.type === "homecard") return <>{{ rate: "Rated", missed: "Marked missed", later: "Put off rating", next: "Opened their next screening", map: "Got directions to", soon: "Opened films starting soon", recap: "Opened their recap", glimpse: "Opened Share your IFFK" }[e.val ?? ""] ?? e.val} {film} from Home{e.val === "rate" && e.num ? ` (★ ${fmtStars(e.num)})` : ""}</>;
    if (e.type === "invite") return <>{(e.val ?? "").startsWith("shown") ? `Saw the “Plan your IFFK with this app” bar (first visit, ${e.val === "shown:review" ? "from a shared review" : "from a film link"}) on` : e.val === "start" ? "Tapped Start on the welcome bar on" : "Closed the welcome bar on"} {film}</>;
    if (e.type === "shareopen") return <>Opened a shared review link for {film}</>;
    if (e.type === "net") return <>{e.val === "offline" ? "Tapped a link while offline" : e.val === "stuck" ? "Waited over 12 s for a page" : e.val === "retry" ? "Tapped “Try again” on a slow page" : `A page took ${e.num ?? "?"} s to open`}{film ? <> ({film})</> : null}</>;
    if (e.type === "trust" || e.type === "untrust") return <>{e.type === "trust" ? "Trusted a reviewer" : "Stopped trusting a reviewer"}</>;
    if (e.type === "plan") return e.screening ? <>Picked the {e.screening.when} screening of {film} at {e.screening.venue}</> : <>Cleared the screening for {film}</>;
    return <>{ACTION[e.type] ?? e.type} {film}</>;
  };
  // group the timeline by day
  const groups: { day: string; items: Detail["timeline"] }[] = [];
  for (const e of d.timeline.slice(0, limit)) {
    const day = dayOf(e.ts);
    if (groups[groups.length - 1]?.day !== day) groups.push({ day, items: [] });
    groups[groups.length - 1].items.push(e);
  }
  const multi = d.devices.length > 1;
  return (
    <div className="pdetail-body">
      {(d.name || d.email) && <p className="pwho"><b>{d.name}</b>{d.email && <> <a href={`mailto:${d.email}`}>{d.email}</a></>}{d.signed ? `, signed in with Google${d.accountSince ? ` since ${when(d.accountSince)}` : ""}${d.signedOut ? `, signed out ${when(d.signedOut)}` : ""}` : ", reviewer name"}</p>}
      <div className="pcols">
        <div>
          <h3>Devices</h3>
          <ul className="plain">{d.devices.map((v) => <li key={v.n}>{multi ? `Device ${v.n}: ` : ""}{v.platform ? `${v.browser ?? ""} on ${v.platform}, ` : ""}first seen {when(v.firstSeen)}, last seen {when(v.lastSeen)}{v.installed ? ", installed" : ""}{v.source ? `, came from ${SOURCE[v.source] ?? v.source}` : ""}{v.sharingOff ? `, stopped sharing ${when(v.sharingOff)}` : ""}</li>)}</ul>
          <h3>Taste</h3>
          {d.taste?.set ? (
            <ul className="plain">
              {d.taste.loves.length > 0 && <li>Loves: {d.taste.loves.map((x) => `${x.v} (${(DIM[x.dim] ?? x.dim).toLowerCase()})`).join(", ")}</li>}
              {d.taste.avoids.length > 0 && <li>Skips: {d.taste.avoids.map((x) => `${x.v} (${(DIM[x.dim] ?? x.dim).toLowerCase()})`).join(", ")}</li>}
              {d.taste.era !== "both" && <li>Prefers {d.taste.era === "new" ? "new films" : "classics"}</li>}
              {d.taste.maxRuntime && <li>Films up to {d.taste.maxRuntime} minutes</li>}
              {d.taste.warnings.length > 0 && <li>Avoids: {d.taste.warnings.join(", ")}</li>}
            </ul>
          ) : <p className="note">No taste set.</p>}
        </div>
        <div>
          <h3>Their list now</h3>
          {(["must", "maybe", "seen", "skip"] as const).map((k) => byPick(k).length > 0 && (
            <p key={k} className="plist"><b>{PICK[k]} ({byPick(k).length}):</b> {byPick(k).map((p, i) => <span key={p.slug}>{i > 0 && ", "}<Link href={`/film/${p.slug}/`} target="_blank">{p.title}</Link>{p.stars ? ` ★ ${fmtStars(p.stars)}` : ""}</span>)}</p>
          ))}
          {!d.picks.length && <p className="note">Nothing on their list.</p>}
          {d.planned.length > 0 && <>
            <h3>Screenings they picked ({d.planned.length})</h3>
            <ul className="plain pplanned">{d.planned.map((x) => <li key={x.id}><time>{x.when}</time><Link href={`/film/${x.slug}/`} target="_blank">{x.title}</Link>, {x.venue}</li>)}</ul>
          </>}
          {d.reviews.length > 0 && <>
            <h3>Reviews ({d.reviews.length})</h3>
            {d.reviews.map((r) => <p key={r.slug} className="plist"><Link href={`/film/${r.slug}/`} target="_blank">{r.title}</Link> ★ {fmtStars(r.stars)}{r.status !== "visible" ? ` (${r.status})` : ""}: {r.body}</p>)}
          </>}
        </div>
      </div>
      <h3>History</h3>
      {!d.timeline.length && <p className="note">No activity recorded.</p>}
      {groups.map((g) => (
        <div key={g.day} className="pday">
          <b>{g.day}</b>
          <ul className="plain">
            {g.items.map((e, i) => <li key={i}><time>{new Date(e.ts).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}</time>{line(e)}{multi ? <small> (device {e.device})</small> : null}</li>)}
          </ul>
        </div>
      ))}
      {d.timeline.length > limit && <button className="linkbtn more" onClick={() => setLimit(limit + 100)}>Show earlier ({d.timeline.length - limit} more)</button>}
      {d.timeline.length >= 400 && limit >= 400 && <p className="note">Showing the latest 400 actions.</p>}
    </div>
  );
}
