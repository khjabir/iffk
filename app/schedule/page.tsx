"use client";
import Link from "next/link";
import { promptInstall, useInstall } from "@/lib/install";
import { useEffect, useMemo, useRef, useState } from "react";
import { SCHEDULE, BY_SLUG, FILMS, fmtRuntime, origTitle } from "@/lib/data";
import { SCREENINGS, VENUES, clashesWith, dayLabel, festDay, festTime, inWindow, isAfterMidnight, shortDate, sid, timeLabel, todayFestDay, type TimeWindow } from "@/lib/schedule";
import { actions, getState, useStore } from "@/lib/store";
import { track } from "@/lib/track";
import { Poster, toast } from "@/components/ui";
import { I, PickIcon } from "@/components/icons";
import { PickerSheet, type PickerGroup } from "@/components/picker";
import { SeqDots } from "@/components/seqdots";
import { ClashNote } from "@/components/screenings";
import { sectionCode } from "@/lib/sections";
import { tier, useMatcher } from "@/components/match";
import { fmtStars } from "@/lib/stars";
import type { Screening } from "@/lib/types";
import { MovedTag } from "@/components/moved";

const TAB_KEY = "iffk26.schedTab";
/** A screening of a film on your list (or one you're going to). */
const isMine = (list: Record<string, { pick: string; screening?: string }>, s: Screening) => {
  const e = list[s.slug];
  return !!e && (e.screening === sid(s) || (e.pick !== "skip" && e.pick !== "seen"));
};
const AREAS = [...new Set((SCHEDULE.venues ?? []).map((v) => v.area).filter(Boolean))] as string[];
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Parts of the day, by start time (IST). Late shows after midnight count as "Late". */
const WHEN = [
  { key: "morning", label: "Morning", test: (h: number) => h >= 5 && h < 12 },
  { key: "afternoon", label: "Afternoon", test: (h: number) => h >= 12 && h < 17 },
  { key: "evening", label: "Evening", test: (h: number) => h >= 17 && h < 21 },
  { key: "late", label: "Late night", test: (h: number) => h >= 21 || h < 5 },
] as const;
/**
 * "For you": your best-matching films (the top 30% of the programme by match score, and at least a "good match"),
 * plus anything on your list. Match scores bunch together, so a fixed bar would let most films through.
 */
const FOR_YOU_KEY = "iffk26.schedForYou";
const GOOD_MATCH = 63;
const TOP_SHARE = 0.3;
const hourIST = (iso: string) => Number(new Date(iso).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }));

function OfflineCard() {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [prog, setProg] = useState(0);
  const inst = useInstall(); // Chrome's install prompt is caught when the app starts (lib/install)
  const standalone = !!inst?.standalone;
  const saveAll = async () => {
    setState("busy");
    const urls = ["/", "/browse/", "/search/", "/list/", "/schedule/", "/films/", "/taste/", "/taste.json", "/search-extra.json", ...FILMS.map((f) => `/film/${f.s}/`)];
    const cache = await caches.open("iffk-pages-v1");
    let n = 0;
    for (let i = 0; i < urls.length; i += 6) {
      await Promise.all(urls.slice(i, i + 6).map(async (u) => { try { const r = await fetch(u); if (r.ok) await cache.put(u, r); } catch {} }));
      n = Math.min(urls.length, i + 6);
      setProg(Math.round((n / urls.length) * 100));
    }
    const imgs = await caches.open("iffk-img-v1");
    const posters = FILMS.map((f) => f.p).filter(Boolean) as string[];
    for (let i = 0; i < posters.length; i += 8) {
      await Promise.all(posters.slice(i, i + 8).map(async (u) => { try { if (!(await imgs.match(u))) { const r = await fetch(u, u.startsWith("/") ? {} : { mode: "no-cors" }); await imgs.put(u, r); } } catch {} }));
    }
    setState("done");
    track("offline", null, "schedule");
    toast("Programme saved for offline use");
  };
  return (
    <>
      <div className="notice">
        <h2>Use it without signal</h2>
        <p>Theatre halls often have no network. Save every film page and poster to this phone now.</p>
        <div style={{ marginTop: 12 }}>
          {state === "done" ? <p style={{ color: "var(--leaf)", fontWeight: 600 }}>Saved. The whole programme works offline.</p> :
            <button className="btn primary press" disabled={state === "busy"} onClick={saveAll}>{state === "busy" ? `Saving… ${prog}%` : "Save programme offline"}</button>}
        </div>
      </div>
      {!standalone && (
        <div className="notice">
          <h2>Add to your home screen</h2>
          {inst?.canPrompt ? (
            <><p>Install it like an app, with its own icon and full screen.</p><button className="btn quiet press" style={{ marginTop: 12 }} onClick={() => { track("install", undefined, "prompt"); void promptInstall(); }}>Install app</button></>
          ) : (
            <p>On iPhone, tap Share in Safari, then Add to Home Screen. On Android, open the Chrome menu and tap Install app.</p>
          )}
        </div>
      )}
    </>
  );
}

export default function SchedulePage() {
  const list = useStore((s) => s.list);
  const [mineOnly, setMineState] = useState(false);
  const [pref, setPref] = useState<"mine" | "all" | null>(null);
  // tab chosen by the person: remembered on this device
  const setMineOnly = (m: boolean) => {
    setMineState(m);
    setPref(m ? "mine" : "all");
    try { localStorage.setItem(TAB_KEY, m ? "mine" : "all"); } catch {}
  };
  const [place, setPlace] = useState("");
  const [q, setQ] = useState("");
  const [when, setWhen] = useState("");
  const [section, setSection] = useState("");
  const [sheet, setSheet] = useState<"" | "venue" | "section">("");
  const { score, active: matchOn } = useMatcher();
  const [forYouPref, setForYouPref] = useState(false);
  useEffect(() => { try { setForYouPref(localStorage.getItem(FOR_YOU_KEY) === "1"); } catch {} }, []);
  const setForYou = (v: boolean) => { setForYouPref(v); try { localStorage.setItem(FOR_YOU_KEY, v ? "1" : "0"); } catch {} };
  const forYou = forYouPref && matchOn;
  const bar = useMemo(() => {
    if (!matchOn) return 101;
    const all = FILMS.map((f) => score(f)?.pct ?? 0).sort((a, b) => b - a);
    return Math.max(GOOD_MATCH, all[Math.floor(all.length * TOP_SHARE)] ?? GOOD_MATCH);
  }, [matchOn, score]);
  const [hidePast, setHidePast] = useState(true);
  // a time window from My plan's chips (?from=14:00&to=17:30, &fit=1 for "films that fit this gap")
  const [win, setWin] = useState<TimeWindow | null>(null);
  const winRef = useRef<TimeWindow | null>(null);
  const days = useMemo(() => [...new Set(SCREENINGS.map((s) => festDay(s.start)))], []);
  const [day, setDayState] = useState(days[0]);
  const [now, setNow] = useState(0);
  // open on today during the festival, and remember the day in the address so Back returns to it
  useEffect(() => {
    setNow(Date.now());
    const sp = new URLSearchParams(location.search);
    const q = sp.get("day");
    const t = todayFestDay();
    const d = q && days.includes(q) ? q : t ?? days[0];
    setDayState(d);
    const from = festTime(d, sp.get("from") ?? ""), to = festTime(d, sp.get("to") ?? "");
    if (from != null && to != null && to > from) { winRef.current = { from, to, fit: sp.get("fit") === "1" }; setWin(winRef.current); setHidePast(false); }
  }, [days]);
  // Which tab a day opens on: Everything if you prefer it, or if none of your films screen that day; otherwise My films.
  useEffect(() => {
    let p = pref;
    if (p === null) { try { const v = localStorage.getItem(TAB_KEY); p = v === "mine" || v === "all" ? v : null; } catch {} if (p) setPref(p); }
    const saved = getState().list; // read the saved list directly: on the first render the page hasn't loaded it yet
    const hasMine = SCREENINGS.some((s) => festDay(s.start) === day && isMine(saved, s));
    setMineState(p !== "all" && hasMine && !winRef.current); // a time window looks at everything on at that time
    // only when the day changes: adding a film while browsing Everything mustn't switch tabs under you
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);
  // keep the chosen day's chip visible in the row (later festival days start off-screen on a phone)
  const dayRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = dayRow.current, on = row?.querySelector<HTMLElement>(".chip.on");
    if (!row || !on) return;
    const r = row.getBoundingClientRect(), c = on.getBoundingClientRect();
    if (c.left < r.left || c.right > r.right) row.scrollBy({ left: c.left - r.left - (r.width - c.width) / 2 });
  }, [day]);
  const setDay = (d: string) => {
    setDayState(d);
    winRef.current = null; setWin(null);
    try { history.replaceState(history.state, "", `/schedule/?day=${d}`); } catch {}
  };

  if (!SCHEDULE.published || !SCREENINGS.length) {
    const must = FILMS.filter((f) => list[f.s]?.pick === "must");
    return (
      <main>
        <div className="largetitle" style={{ paddingTop: "calc(var(--safe-top) + 26px)" }}>
          <h1>Schedule</h1>
          <p>Screening times are not out yet.</p>
        </div>
        <div className="notice">
          <h2>Shortlist now, slot later</h2>
          <p>When IFFK publishes the schedule, every screening of the films on your list will show here by day and venue, with clashes flagged.{must.length ? ` You have ${must.length} must-see ${must.length === 1 ? "film" : "films"} ready.` : ""}</p>
          <Link prefetch={false} href={must.length ? "/list/" : "/"} className="btn quiet press" style={{ marginTop: 12 }}>{must.length ? "Review my list" : "Start a shortlist"}</Link>
        </div>
        <OfflineCard />
      </main>
    );
  }

  const chosen = new Set(Object.values(list).map((e) => e.screening).filter(Boolean));
  const allIds = new Set(SCREENINGS.map(sid));
  // a screening you picked that no longer exists: IFFK moved or cancelled it
  const moved = Object.entries(list).filter(([, e]) => e.screening && !allIds.has(e.screening)).map(([slug]) => slug);
  const chosenScreenings = SCREENINGS.filter((s) => chosen.has(sid(s)));
  const atPlace = (venue: string) => !place || venue === place || VENUES[venue]?.area === place;
  const isToday = now > 0 && todayFestDay(now) === day;
  const notOver = (start: string) => !isToday || !hidePast || Date.parse(start) + 30 * 60000 > now;
  const qn = norm(q.trim());
  const matchesQ = (s: Screening) => {
    if (!qn) return true;
    const f = BY_SLUG[s.slug];
    return !!f && norm([f.t, f.o ?? "", ...(f.k ?? []), ...f.d, ...f.c, f.sec, s.venue].join(" ")).includes(qn);
  };
  const suits = (s: Screening) => {
    const e = list[s.slug];
    if (e && e.pick !== "skip") return true; // your own picks always show
    const f = BY_SLUG[s.slug];
    return !!f && (score(f)?.pct ?? 0) >= bar;
  };
  const inWhen = (iso: string) => !when || WHEN.find((w) => w.key === when)!.test(hourIST(iso));
  const dayAll = SCREENINGS.filter((s) => festDay(s.start) === day);
  const shown = dayAll.filter((s) => atPlace(s.venue) && notOver(s.start) && inWhen(s.start) && matchesQ(s) &&
    (!section || BY_SLUG[s.slug]?.sec === section) && (!forYou || suits(s)) &&
    (!mineOnly || chosen.has(sid(s)) || isMine(list, s)) && (!win || inWindow(s, win)));
  const events = mineOnly || qn || section || win ? [] : (SCHEDULE.events ?? []).filter((e) => festDay(e.start) === day && atPlace(e.venue) && notOver(e.start) && inWhen(e.start));
  const filtered = !!(qn || when || section || place || forYou);
  const clearAll = () => { setQ(""); setWhen(""); setSection(""); setPlace(""); setForYou(false); };
  // picker options, with how many screenings each has on this day
  const venueGroups: PickerGroup[] = AREAS.map((a) => {
    const vs = Object.values(VENUES).filter((v) => v.area === a);
    const n = (name: string) => dayAll.filter((s) => s.venue === name).length;
    return { label: a, all: { value: a, label: `All of ${a}`, count: vs.reduce((t, v) => t + n(v.name), 0) },
      items: vs.map((v) => ({ value: v.name, label: v.name, sub: v.address, count: n(v.name) })) };
  });
  const secCount = new Map<string, number>();
  for (const s of dayAll) { const sec = BY_SLUG[s.slug]?.sec; if (sec) secCount.set(sec, (secCount.get(sec) ?? 0) + 1); }
  const sectionGroups: PickerGroup[] = [{ items: [...secCount.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([sec, n]) => ({ value: sec, label: sec, sub: sectionCode(sec) ?? undefined, count: n })) }];
  const items = [...shown.map((s) => ({ k: "s" as const, start: s.start, s })), ...events.map((e) => ({ k: "e" as const, start: e.start, e }))]
    .sort((a, b) => a.start.localeCompare(b.start));
  const going = chosenScreenings.filter((s) => festDay(s.start) === day).length;

  return (
    <main>
      <div className="largetitle" style={{ paddingTop: "calc(var(--safe-top) + 26px)" }}>
        <h1>Schedule</h1>
        <p>{SCREENINGS.length} screenings over {days.length} days, at {Object.keys(VENUES).length} screens.</p>
      </div>
      {moved.length > 0 && (
        <div className="notice" style={{ borderLeft: "3px solid var(--kumkum)" }}>
          <h2>Screening times changed</h2>
          <p>IFFK changed the schedule for {moved.map((s) => BY_SLUG[s]?.t ?? s).join(", ")}. Your picks are kept; choose a new screening below.</p>
          <div className="chips" style={{ padding: 0, marginTop: 10, flexWrap: "wrap" }}>
            {moved.map((s) => <button key={s} className="chip press" onClick={() => { actions.setScreening(s, undefined); setMineOnly(true); }}>Clear old time for {BY_SLUG[s]?.t ?? s}</button>)}
          </div>
        </div>
      )}
      <div className="chips ui" style={{ marginTop: 12 }} ref={dayRow}>
        {days.map((d) => <button key={d} className={`chip press ${d === day ? "on" : ""}`} onClick={() => setDay(d)}>{dayLabel(d)}</button>)}
      </div>
      <div className="schedctl ui">
        <div className="seg" style={{ margin: 0 }}>
          <button aria-pressed={mineOnly} onClick={() => setMineOnly(true)}>My films</button>
          <button aria-pressed={!mineOnly} onClick={() => setMineOnly(false)}>Everything</button>
        </div>
        <button className={`venuesel press${place ? " on" : ""}`} onClick={() => setSheet("venue")} aria-label="Choose venue">
          <span>{place || "All venues"}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      </div>
      <label className="searchbox schedsearch">
        <I.search />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Film, director, country…" enterKeyHint="search" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
        {q && <button aria-label="Clear search" onClick={() => setQ("")} style={{ width: 20, height: 20, color: "var(--kasavu-dim)" }}><I.x /></button>}
      </label>
      {win && (
        <div className="winbar">
          <span>{win.fit ? "Films that fit" : "Starting"} {timeLabel(new Date(win.from).toISOString())} – {timeLabel(new Date(win.to).toISOString())}</span>
          <button className="linkbtn press" onClick={() => { winRef.current = null; setWin(null); try { history.replaceState(history.state, "", `/schedule/?day=${day}`); } catch {} }}>Show the whole day</button>
        </div>
      )}
      <div className="chips ui schedfilters">
        {matchOn && (
          <button className={`chip press foryou ${forYou ? "on" : ""}`} aria-pressed={forYou} onClick={() => setForYou(!forYou)} title="Films that match your taste, plus the ones on your list">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M11 2.5c.4 4.6 2.4 6.6 7 7-4.6.4-6.6 2.4-7 7-.4-4.6-2.4-6.6-7-7 4.6-.4 6.6-2.4 7-7Z" /></svg>For you
          </button>
        )}
        {WHEN.map((w) => <button key={w.key} className={`chip press ${when === w.key ? "on" : ""}`} aria-pressed={when === w.key} onClick={() => setWhen(when === w.key ? "" : w.key)}>{w.label}</button>)}
        <button className={`chip press ${section ? "on" : ""}`} onClick={() => setSheet("section")}>{section ? (sectionCode(section) ?? section) : "Section"} ▾</button>
      </div>
      <PickerSheet open={sheet === "venue"} onClose={() => setSheet("")} title="Venue" placeholder="Search venues or areas" allLabel="All venues"
        groups={venueGroups} value={place} onPick={setPlace} />
      <PickerSheet open={sheet === "section"} onClose={() => setSheet("")} title="Section" placeholder="Search sections" allLabel="All sections"
        groups={sectionGroups} value={section} onPick={setSection} />
      <p className="note schedsum">
        {mineOnly ? `${shown.length} ${shown.length === 1 ? "screening" : "screenings"} of films on your list` : forYou ? `${shown.length} ${shown.length === 1 ? "screening" : "screenings"} for you` : `${shown.length} screenings`}
        {going ? `, ${going} you’re going to` : ""}{place ? ` at ${place}` : ""}.
        {filtered && <> <button className="linkbtn" onClick={clearAll}>Clear filters</button></>}
        {isToday && <> <button className="linkbtn" onClick={() => setHidePast(!hidePast)}>{hidePast ? "Show earlier ones" : "Hide finished"}</button></>}
      </p>
      <div style={{ marginTop: 4 }}>
        {items.map((it) => {
          if (it.k === "e") {
            const e = it.e;
            return (
              <div key={`${e.title}@${e.start}`} className="slot event">
                <div><div className="time">{timeLabel(e.start)}</div></div>
                <div><b>{e.title}</b><small style={{ display: "block", color: "var(--kasavu-dim)" }}>{e.venue}</small></div>
              </div>
            );
          }
          const s = it.s;
          const f = BY_SLUG[s.slug];
          if (!f) return null;
          const on = list[s.slug]?.screening === sid(s);
          const cl = on ? clashesWith(s, chosenScreenings) : [];
          const v = VENUES[s.venue];
          const pick = list[s.slug]?.pick;
          const mine = pick === "must" || pick === "maybe" ? pick : null;
          // taste match, quietly under the time; not for films already seen or not wanted
          const m = matchOn && pick !== "seen" && pick !== "skip" ? score(f) : null;
          return (
            <div key={sid(s)} className={`slot${on ? " going" : ""}${mine ? ` mine ${mine}` : ""}${pick === "skip" ? " skipped" : ""}`}>
              <div><div className="time">{timeLabel(s.start)}</div><SeqDots s={s} /><small className="note">{isAfterMidnight(s.start) ? `(${shortDate(s.start)})` : fmtRuntime(f.rt)}</small>{m && <small className={`smatch m${tier(m.pct)}`} title="How well it fits your taste">{m.pct}% match</small>}</div>
              <div style={{ display: "grid", gridTemplateColumns: "44px minmax(0, 1fr) auto", gap: 10, alignItems: "center" }}>
                <Link href={`/film/${f.s}/`} prefetch={false}><Poster f={f} width={44} noMark /></Link>
                <div>
                  {mine && <span className={`minetag ${mine}`}><PickIcon pick={mine} size={11} />{mine === "must" ? "Must see" : "Maybe"}{on ? (list[s.slug]?.reserved === sid(s) ? ", going, reserved" : ", going") : ""}</span>}
                  {pick === "skip" && <span className="minetag skip"><PickIcon pick="skip" size={11} />Not interested</span>}
                  {pick === "seen" && <span className="minetag seen"><PickIcon pick="seen" size={11} />Already seen{list[s.slug]?.stars ? `, ★ ${fmtStars(list[s.slug]!.stars!)}` : ""}</span>}
                  <Link href={`/film/${f.s}/`} prefetch={false}>
                    <b style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: 16 }}>{f.t}</b>
                    {origTitle(f) && <small className="origline">{origTitle(f)}</small>}
                  </Link>
                  <small style={{ display: "block", color: "var(--kasavu-dim)" }}>
                    {v?.map ? <a href={v.map} target="_blank" rel="noopener" className="venuelink">{s.venue}</a> : s.venue}{v?.area ? `, ${v.area}` : ""}{s.note ? `. ${s.note}` : ""}
                  </small>
                  <MovedTag s={s} />
                  <ClashNote with={cl} />
                </div>
                <button className={`chip press ${on ? "on" : ""}`} aria-pressed={on} onClick={() => actions.setScreening(s.slug, on ? undefined : sid(s))}>{on ? "Going" : "Go"}</button>
              </div>
            </div>
          );
        })}
        {mineOnly && items.length > 0 && (() => {
          const more = dayAll.filter((s) => atPlace(s.venue) && notOver(s.start) && inWhen(s.start) && matchesQ(s) && (!section || BY_SLUG[s.slug]?.sec === section)).length - shown.length;
          return more > 0 ? (
            <div className="seeall">
              <button className="btn quiet press" onClick={() => setMineOnly(false)}>See everything on {dayLabel(day)}</button>
              <small>{more} more {more === 1 ? "screening" : "screenings"}{filtered ? " with these filters" : ""}</small>
            </div>
          ) : null;
        })()}
        {!items.length && (
          <div className="empty">
            <p>{filtered ? "Nothing matches these filters on this day." : mineOnly ? "None of your films screen this day." : "No screenings this day."}</p>
            {filtered && <button className="btn quiet press" style={{ marginTop: 10 }} onClick={clearAll}>Clear filters</button>}
            {mineOnly && !filtered && <button className="btn quiet press" style={{ marginTop: 10 }} onClick={() => setMineOnly(false)}>See everything on {dayLabel(day)}</button>}
          </div>
        )}
      </div>
      {SCHEDULE.source && <p className="note" style={{ padding: "14px var(--pad) 0" }}>{SCHEDULE.source} Check the venue and screen before you travel.</p>}
      <OfflineCard />
    </main>
  );
}
