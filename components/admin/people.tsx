"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BarList, Columns, Kpi, fmt, pct } from "./charts";
import { fmtStars } from "@/lib/stars";

/* ---------------- types (match /api/admin/users) ---------------- */
type Seg = { people: number; devices: number; avgFilms: number; avgDays: number; avgShortlist: number; taste: number; shortlisted: number; rated: number; reviewed: number; returning: number; installed: number; trailer: number };
type Person = {
  id: string; signed: boolean; devices: number; installed: boolean; isNew: boolean; firstSeen: string; lastSeen: string; lastActive: string | null;
  views: number; films: number; filmsAll: number; trailers: number; searches: number; shares: number; days: number; daysAll: number;
  must: number; maybe: number; seen: number; skip: number; rated: number; reviews: number;
  taste: boolean; tasteLoves: number; tasteAvoids: number; tasteTop: string[];
};
type UsersData = {
  days: number;
  counts: Record<"devices" | "active_devices" | "new_devices" | "devices_with_events" | "devices_no_events" | "accounts" | "signed_devices" | "people" | "peopleActive" | "peopleNew" | "signedActive" | "multiDevice", number>;
  segments: Record<"signedIn" | "anonymous" | "withTaste" | "noTaste" | "all", Seg>;
  dists: Record<"shortlist" | "films" | "days", { label: string; n: number }[]>;
  taste: { people: number; avgDims: number; love: { dim: string; value: string; n: number }[]; avoid: { dim: string; value: string; n: number }[] };
  cohorts: { day: string; people: number; came_back: number; after_week: number }[];
  people: Person[]; peopleTotal: number;
};
type Detail = {
  id: string; signed: boolean; devices: { n: number; firstSeen: string; lastSeen: string; installed: boolean }[];
  taste: { set: boolean; loves: { dim: string; v: string }[]; avoids: { dim: string; v: string }[]; era: string; maxRuntime: number | null; warnings: string[]; updated: string } | null;
  picks: { slug: string; title: string; pick: string; stars: number | null; updated: string }[];
  timeline: { ts: string; type: string; slug: string | null; title: string | null; val: string | null; num: number | null; device: number }[];
};

function Card({ title, note, right, children }: { title: string; note?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <div className="card-head"><div><h2>{title}</h2>{note && <p className="note">{note}</p>}</div>{right}</div>
      {children}
    </section>
  );
}

const when = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "–");
const dayOf = (d: string) => new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const PICK: Record<string, string> = { must: "Must see", maybe: "Maybe", seen: "Seen", skip: "Not interested", none: "Removed from list" };
const DIM: Record<string, string> = { language: "Language", genre: "Genre", country: "Country", region: "Region", director: "Director", actor: "Actor", studio: "Studio", circuit: "Festival", section: "Section" };

const FILTERS = [["all", "Everyone"], ["signed", "Signed in"], ["anon", "Not signed in"], ["taste", "Taste set"], ["notaste", "No taste"], ["listed", "Has a shortlist"], ["new", "New this period"]] as const;
type FilterKey = (typeof FILTERS)[number][0];
const SORTS = [["activity", "Most active"], ["films", "Films opened"], ["shortlist", "Shortlist size"], ["days", "Days active"], ["recent", "Last active"], ["first", "First seen"]] as const;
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
      || (filter === "notaste" && !p.taste) || (filter === "listed" && p.must + p.maybe > 0) || (filter === "new" && p.isNew);
    const key = (p: Person) => sort === "films" ? p.films : sort === "shortlist" ? p.must + p.maybe : sort === "days" ? p.days
      : sort === "recent" ? Date.parse(p.lastActive ?? p.lastSeen) : sort === "first" ? Date.parse(p.firstSeen) : p.views + 3 * (p.must + p.maybe);
    return d.people.filter(f).filter((p) => !find || p.id.startsWith(find.trim().toLowerCase())).sort((a, b) => key(b) - key(a));
  }, [d, filter, sort, find]);

  if (err) return <p className="formerr">{err}</p>;
  if (!d) return <p className="note empty-chart">Loading people…</p>;
  const c = d.counts, S = d.segments;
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
        <Kpi label="People active" value={fmt(c.peopleActive)} sub={`${fmt(c.active_devices)} phones and browsers; ${fmt(c.people)} people in total`} />
        <Kpi label="New people" value={fmt(c.peopleNew)} sub={`first came in the ${periodName}`} />
        <Kpi label="Signed in" value={fmt(c.signedActive)} sub={`${share(c.signedActive, c.peopleActive)} of active people; ${fmt(c.accounts)} accounts in total`} />
        <Kpi label="Set their taste" value={pct(S.all.taste)} sub={`${fmt(Math.round(S.all.taste * S.all.people))} people`} />
        <Kpi label="Have a shortlist" value={pct(S.all.shortlisted)} sub={`${fmt(S.all.avgShortlist, 1)} films each on average`} />
        <Kpi label="Came back" value={pct(S.all.returning)} sub="used the app on 2 or more days" />
      </div>

      <Card title="How people are counted" note="Why these numbers can differ from the Overview tab.">
        <ul className="plain">
          <li><b>Visiting again doesn’t count twice.</b> Each phone or browser gets a random ID the first time it opens the app and keeps it, so someone who comes back every day is still one person.</li>
          <li><b>One person on two devices counts twice</b> (say a phone and a laptop), unless they signed in with Google on both. This tab joins every device signed in to the same account into one person; {fmt(c.multiDevice)} {c.multiDevice === 1 ? "person uses" : "people use"} more than one device. The Overview tab counts devices.</li>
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

      <Card title="Everyone"
        note={<>Each row is one person, shown by a short code, never a name or email: usage stays anonymous, as the app promises. Open a row to see their shortlist, taste and history. {d.peopleTotal > d.people.length ? `The ${fmt(d.people.length)} most active of ${fmt(d.peopleTotal)} people are listed.` : ""}</>}
        right={<div className="admin-actions" style={{ flexWrap: "wrap" }}>
          <input className="admin-input" placeholder="Find a code" value={find} onChange={(e) => setFind(e.target.value)} style={{ width: 130 }} />
          <select className="admin-input" value={filter} onChange={(e) => { setFilter(e.target.value as FilterKey); setLimit(40); }} aria-label="Show">{FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="admin-input" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort by">{SORTS.map(([k, l]) => <option key={k} value={k}>Sort: {l}</option>)}</select>
        </div>}>
        <div className="tablewrap">
          <table className="admin-table people">
            <thead><tr><th>Person</th><th>Films</th><th>Days</th><th>Must see</th><th>Maybe</th><th>Seen</th><th>Not int.</th><th>Rated</th><th>Trailers</th><th>Searches</th><th>Last active</th></tr></thead>
            <tbody>
              {rows.slice(0, limit).map((p) => (
                <PersonRow key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} H={H} />
              ))}
              {!rows.length && <tr><td colSpan={11} className="note">Nobody matches.</td></tr>}
            </tbody>
          </table>
        </div>
        {rows.length > limit && <button className="linkbtn more" onClick={() => setLimit(limit + 60)}>Show more ({rows.length - limit} left)</button>}
      </Card>
    </>
  );
}

function PersonRow({ p, open, onToggle, H }: { p: Person; open: boolean; onToggle: () => void; H: Record<string, string> }) {
  const badges = [p.signed && "Signed in", p.devices > 1 && `${p.devices} devices`, p.taste && "Taste set", p.installed && "Installed", p.isNew && "New", p.reviews > 0 && `${p.reviews} review${p.reviews === 1 ? "" : "s"}`].filter(Boolean) as string[];
  return (
    <>
      <tr className={open ? "open" : undefined}>
        <td>
          <button className="personbtn" onClick={onToggle} aria-expanded={open}><code className="who">{p.id}</code><span>{open ? "Hide" : "Open"}</span></button>
          {badges.length > 0 && <span className="pbadges">{badges.map((b) => <i key={b}>{b}</i>)}</span>}
          {p.tasteTop.length > 0 && <small>Loves {p.tasteTop.join(", ")}</small>}
        </td>
        <td>{fmt(p.films)}</td><td>{fmt(p.days)}</td><td>{fmt(p.must)}</td><td>{fmt(p.maybe)}</td><td>{fmt(p.seen)}</td><td>{fmt(p.skip)}</td>
        <td>{fmt(p.rated)}</td><td>{fmt(p.trailers)}</td><td>{fmt(p.searches)}</td><td>{when(p.lastActive ?? p.lastSeen)}</td>
      </tr>
      {open && <tr className="pdetail"><td colSpan={11}><PersonDetail id={p.id} H={H} /></td></tr>}
    </>
  );
}

const ACTION: Record<string, string> = { view: "Opened", trailer: "Played the trailer of", pick: "Marked", rate: "Rated", search: "Searched for", filter: "Filtered by", sort: "Sorted by", share: "Shared", offline: "Saved for offline use", install: "Installed the app", page: "Opened a page", tags: "Tagged" };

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
      <div className="pcols">
        <div>
          <h3>Devices</h3>
          <ul className="plain">{d.devices.map((v) => <li key={v.n}>{multi ? `Device ${v.n}: ` : ""}first seen {when(v.firstSeen)}, last seen {when(v.lastSeen)}{v.installed ? ", installed" : ""}</li>)}</ul>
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
