"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AROUND_MS, BY_ID, SCREENINGS, VENUES, clashesWith, dayLabel, dayLong, endOf, festDay, isAfterMidnight, screeningsIn, screeningsOf, shortDate, sid, timeLabel, todayFestDay, windowHref, type TimeWindow } from "@/lib/schedule";
import { BY_SLUG, fmtRuntime, origTitle } from "@/lib/data";
import { actions, useStore } from "@/lib/store";
import { Poster, toast } from "./ui";
import { ClashNote } from "./screenings";
import { SeqDots } from "./seqdots";
import { StarPicker, rateFeedback } from "./rate";
import type { Screening } from "@/lib/types";
import { MovedTag } from "./moved";
import { TakeSheet } from "./take";
import dynamic from "next/dynamic";
const RecapSheet = dynamic(() => import("./recap").then((m) => m.RecapSheet), { ssr: false });

export const GoingIcon = ({ size = 14 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="m9 15 2 2 4-4" />
  </svg>
);

type Item = { slug: string; s: Screening };

/** Every screening you said you're going to, in time order, across all festival days. */
export function useGoing(): Item[] {
  const list = useStore((st) => st.list);
  return Object.entries(list)
    .filter(([slug, e]) => e.screening && e.pick !== "skip" && BY_ID[e.screening] && BY_SLUG[slug])
    .map(([slug, e]) => ({ slug, s: BY_ID[e.screening!] }))
    .sort((a, b) => a.s.start.localeCompare(b.s.start));
}

/**
 * My festival → Going: your own schedule, day by day, without the films you didn't pick.
 * After a show ends it asks whether you made it: Seen (then rate it) or Missed (then pick another showing).
 */
export function GoingView() {
  const items = useGoing();
  const list = useStore((st) => st.list);
  const learning = useStore((st) => st.taste?.learn !== false);
  const [now, setNow] = useState(0);
  const [hidePast, setHidePast] = useState(false);
  const [toReserve, setToReserve] = useState(false); // show only upcoming screenings without a seat yet
  const [recap, setRecap] = useState(false);
  const anyList = useStore((st) => Object.values(st.list).some((e) => e.pick !== "skip"));
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!items.length) return (
    <div className="empty">
      <h2>No screenings picked yet</h2>
      <p>Tap Go on a screening in the schedule or on a film’s page, and your own day-by-day schedule builds up here.</p>
      <Link href="/schedule/" className="btn primary press" prefetch={false}>Open the schedule</Link>
    </div>
  );

  const chosen = items.map((x) => x.s);
  const doneAt = (x: Item) => { const rt = BY_SLUG[x.slug]?.rt; return rt ? Date.parse(x.s.start) + rt * 60000 : endOf(x.s); };
  const past = now ? items.filter((x) => doneAt(x) < now) : [];
  const isReserved = (x: Item) => list[x.slug]?.reserved === sid(x.s);
  const upcoming = now ? items.filter((x) => Date.parse(x.s.start) > now) : items;
  const unreserved = upcoming.filter((x) => !isReserved(x));
  const reservedN = items.filter(isReserved).length;
  const shown = toReserve ? unreserved : hidePast ? items.filter((x) => !past.includes(x)) : items;
  const days = [...new Set(shown.map((x) => festDay(x.s.start)))];
  // days before today start folded (tap to open); the choice is kept while you move around the app
  const today = now ? todayFestDay(now) : null;
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [foldsRead, setFoldsRead] = useState(false);
  useEffect(() => { try { setFolded(JSON.parse(sessionStorage.getItem(FOLD_KEY) || "{}")); } catch {} setFoldsRead(true); }, []);
  const isFolded = (d: string) => folded[d] ?? (!!today && d < today);
  const toggleDay = (d: string) => {
    const next = { ...folded, [d]: !isFolded(d) };
    setFolded(next);
    try { sessionStorage.setItem(FOLD_KEY, JSON.stringify(next)); } catch {}
  };
  // open at today: once, when the plan first shows. Only after the clock and the saved folds are in: folding the
  // earlier days takes height away above today, and a scroll made before that would leave you far down the day.
  const scrolled = useRef(false);
  useEffect(() => {
    if (scrolled.current || !days.length || !now || !foldsRead) return;
    scrolled.current = true;
    const today = todayFestDay(now);
    // today, or the next day you have something planned
    const target = days.find((d) => today && d >= today);
    if (!target || target === days[0]) return;
    requestAnimationFrame(() => document.getElementById(`plan-${target}`)?.scrollIntoView({ block: "start" }));
  }, [days, now, foldsRead]);
  const minutes = items.reduce((n, x) => n + (BY_SLUG[x.slug]?.rt ?? 0), 0);
  const clashes = items.filter((x) => clashesWith(x.s, chosen).length).length;
  const toCheck = past.filter((x) => list[x.slug]?.pick !== "seen" && list[x.slug]?.missed !== sid(x.s)).length;

  const share = async () => {
    const lines: string[] = [];
    for (const d of [...new Set(items.map((x) => festDay(x.s.start)))]) {
      lines.push(dayLabel(d));
      for (const x of items.filter((y) => festDay(y.s.start) === d)) lines.push(`• ${timeLabel(x.s.start)}${isAfterMidnight(x.s.start) ? ` (${shortDate(x.s.start)})` : ""}  ${BY_SLUG[x.slug].t}, ${x.s.venue}${isReserved(x) ? " ✓ reserved" : ""}\n  ${location.origin}/film/${x.slug}/`);
      lines.push("");
    }
    const text = `My IFFK 2026 schedule\n\n${lines.join("\n")}\nPlanned with ${location.origin}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch {} }
    await navigator.clipboard.writeText(text);
    toast("Schedule copied");
  };

  return (
    <>
      <p className="note goinghead">
        {items.length} {items.length === 1 ? "screening" : "screenings"} over {new Set(items.map((x) => festDay(x.s.start))).size} {new Set(items.map((x) => festDay(x.s.start))).size === 1 ? "day" : "days"}, about {fmtRuntime(minutes) ?? "0m"} of cinema.
        {clashes > 0 && <span className="clashcount"> {clashes} overlap.</span>}
        {reservedN > 0 && <> {reservedN} reserved.</>}
        {toCheck > 0 && <> {toCheck} to mark as seen or missed.</>}
      </p>
      <div className="goingacts">
        {(unreserved.length > 0 || toReserve) && (
          <button className={`chip press${toReserve ? " on" : ""}`} aria-pressed={toReserve} onClick={() => setToReserve(!toReserve)}>
            Not reserved yet {unreserved.length}
          </button>
        )}
        <button className="chip press" onClick={share}>Share my schedule</button>
        {anyList && <button className="chip press" onClick={() => setRecap(true)}>Share my IFFK</button>}
        {past.length > 0 && !toReserve && <button className="chip press" onClick={() => setHidePast(!hidePast)}>{hidePast ? `Show ${past.length} finished` : "Hide finished"}</button>}
      </div>
      {recap && <RecapSheet open onClose={() => setRecap(false)} />}
      {toReserve && (
        <p className="note goinghead">{unreserved.length ? "Reserve these in the official IFFK app, then tap Reserved on each one here." : "Every upcoming screening has a seat. Nice planning!"}</p>
      )}
      {days.map((d) => {
        const dayItems = shown.filter((x) => festDay(x.s.start) === d);
        const shut = isFolded(d);
        const seenN = dayItems.filter((x) => list[x.slug]?.pick === "seen").length;
        const gaps = toReserve ? [] : freeTime(d, items.filter((x) => festDay(x.s.start) === d), now);
        return (
          <section key={d} className={`goingday${shut ? " shut" : ""}`} id={`plan-${d}`}>
            <h3>
              <button className="dayfold press" aria-expanded={!shut} onClick={() => toggleDay(d)}>
                <span>{dayLong(d)}</span>
                <small>{shut ? `${dayItems.length} ${dayItems.length === 1 ? "screening" : "screenings"}${seenN ? `, ${seenN} seen` : ""}` : ""}</small>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
              </button>
            </h3>
            {!shut && dayItems.map((x) => (
              <div key={x.slug}>
                <GapChip day={d} gap={gaps.find((g) => g.before === x.slug)} />
                <GoingSlot item={x} now={now} chosen={chosen} learning={learning} />
              </div>
            ))}
            {!shut && <GapChip day={d} gap={gaps.find((g) => g.before === null)} />}
          </section>
        );
      })}
    </>
  );
}

const FOLD_KEY = "iffk26.planFold";

type Gap = { w: TimeWindow; n: number; before: string | null; kind: "first" | "between" | "last" };
/**
 * Free time on a day of your plan where at least one film fits: before your first show, between shows, after the last.
 * Counts the screenings that start and finish inside it (endOf allows 15 minutes to walk over), not yet started.
 */
function freeTime(day: string, planned: Item[], now: number): Gap[] {
  const dayAll = SCREENINGS.filter((s) => festDay(s.start) === day);
  if (!dayAll.length) return [];
  const mine = [...planned].sort((a, b) => a.s.start.localeCompare(b.s.start));
  const skip = new Set(mine.map((x) => x.slug));
  const dayStart = Date.parse(dayAll[0].start), dayEnd = Math.max(...dayAll.map(endOf));
  const edges: { from: number; to: number; before: string | null; kind: Gap["kind"] }[] = [];
  let from = dayStart;
  for (const x of mine) {
    edges.push({ from, to: Date.parse(x.s.start), before: x.slug, kind: edges.length ? "between" : "first" }); // a film fits if it ends (plus the walk) before this show
    from = Math.max(from, endOf(x.s)); // endOf already allows 15 minutes to get out and over
  }
  edges.push({ from, to: dayEnd, before: null, kind: "last" });
  const out: Gap[] = [];
  for (const g of edges) {
    const w = { from: Math.max(g.from, now || 0), to: g.to, fit: true };
    if (w.to - w.from < 60 * 60_000) continue;
    const n = screeningsIn(day, w, skip).length;
    if (n) out.push({ w, n, before: g.before, kind: g.kind });
  }
  return out;
}

function GapChip({ day, gap }: { day: string; gap?: Gap }) {
  if (!gap) return null;
  const t = (ms: number) => timeLabel(new Date(ms).toISOString());
  return (
    <Link href={windowHref(day, gap.w)} prefetch={false} className="gapchip press">
      <span className="gapchip-t">{gap.kind === "first" ? `Free until ${t(gap.w.to)}` : gap.kind === "last" ? `Free from ${t(gap.w.from)}` : `Free ${t(gap.w.from)} – ${t(gap.w.to)}`}</span>
      <span className="gapchip-n">{gap.n} {gap.n === 1 ? "film fits" : "films fit"}</span>
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
    </Link>
  );
}

function GoingSlot({ item: { slug, s }, now, chosen, learning }: { item: Item; now: number; chosen: Screening[]; learning: boolean }) {
  const e = useStore((st) => st.list[slug]);
  const f = BY_SLUG[slug];
  const v = VENUES[s.venue];
  const filmEnd = f.rt ? Date.parse(s.start) + f.rt * 60000 : null;
  const end = filmEnd ?? endOf(s);
  const started = !!now && Date.parse(s.start) <= now;
  const over = !!now && end < now;
  const seen = e?.pick === "seen";
  const missed = e?.missed === sid(s);
  const reserved = e?.reserved === sid(s);
  const later = missed ? screeningsOf(slug).filter((o) => sid(o) !== sid(s) && Date.parse(o.start) > now) : [];
  const cl = over ? [] : clashesWith(s, chosen);
  // rating a show you've just seen opens the review sheet (the rating is already saved; writing is optional)
  const mine = useStore((st) => st.me?.reviews?.[slug]);
  const [take, setTake] = useState(false);
  // other films starting around the same time: a way to swap this one for something else
  const st0 = Date.parse(s.start);
  const around: TimeWindow = { from: Math.max(st0 - AROUND_MS, now || 0), to: st0 + AROUND_MS, fit: false };
  const others = started ? 0 : screeningsIn(festDay(s.start), around, new Set([slug])).length;

  return (
    <div className={`slot going${over ? " over" : ""}${missed ? " missed" : ""}${reserved ? " reserved" : ""}`}>
      <div>
        <div className="time">{timeLabel(s.start)}</div>
        <SeqDots s={s} />
        <small className="note">{isAfterMidnight(s.start) ? `(${shortDate(s.start)})` : filmEnd ? `till ${timeLabel(new Date(filmEnd).toISOString())}` : ""}</small>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "44px minmax(0, 1fr) auto", gap: 10, alignItems: "center" }}>
        <Link href={`/film/${slug}/`} prefetch={false}><Poster f={f} width={44} noMark /></Link>
        <div>
          <Link href={`/film/${slug}/`} prefetch={false}>
            <b style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: 16 }}>{f.t}</b>
            {origTitle(f) && <small className="origline">{origTitle(f)}</small>}
          </Link>
          <small style={{ display: "block", color: "var(--kasavu-dim)" }}>
            {v?.map ? <a href={v.map} target="_blank" rel="noopener" className="venuelink">{s.venue}</a> : s.venue}{v?.area ? `, ${v.area}` : ""}{fmtRuntime(f.rt) ? `, ${fmtRuntime(f.rt)}` : ""}
          </small>
          <MovedTag s={s} />
          <ClashNote with={cl} />
        </div>
        {!started && <button className="chip press on" aria-pressed onClick={() => { actions.setScreening(slug, undefined); toast(`Not going to ${f.t}. It stays on your list.`); }}>Going</button>}
        {started && !over && <span className="gstate live">On now</span>}
        {over && seen && <span className="gstate seen">Seen</span>}
        {over && missed && <span className="gstate missed">Missed</span>}
      </div>
      {!started && (
        <div className="gask">
          <button className={`chip press reservebtn${reserved ? " on" : ""}`} aria-pressed={reserved}
            onClick={() => { actions.setReserved(slug, !reserved); toast(reserved ? "Marked as not reserved" : "Seat reserved. See you there!"); }}>
            {reserved ? <><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>Reserved</> : "Mark as reserved"}
          </button>
          {others > 0 && (
            <Link href={windowHref(festDay(s.start), around)} prefetch={false} className="chip press alsochip">
              {others} other {others === 1 ? "film" : "films"} around {timeLabel(s.start)}
            </Link>
          )}
        </div>
      )}
      {started && reserved && !over && <div className="gask"><span className="gstate seen">Seat reserved</span></div>}
      {over && !seen && !missed && (
        <div className="gask">
          <span>Did you go?</span>
          <button className="chip press" onClick={() => { actions.setPick(slug, "seen"); toast("Marked as seen. Rate it below"); }}>Seen it</button>
          <button className="chip press" onClick={() => actions.setMissed(slug, true)}>Missed it</button>
        </div>
      )}
      {over && seen && (
        <div className="gask">
          <StarPicker value={e?.stars} size={22} onChange={(n) => {
            const first = !e?.stars && !e?.note?.trim() && !mine; // only the first rating asks for words; changing stars later doesn't
            actions.setStars(slug, n);
            if (first) setTake(true); else toast(rateFeedback(n, learning));
          }} />
          <TakeSheet slug={slug} title={f.t} open={take} onClose={() => setTake(false)} />
        </div>
      )}
      {over && missed && (
        <div className="gask">
          {later.length ? (
            <>
              <span>Catch it later:</span>
              {later.map((o) => (
                <button key={sid(o)} className="chip press" onClick={() => { actions.setScreening(slug, sid(o)); toast(`Going: ${dayLabel(festDay(o.start))}, ${timeLabel(o.start)}`); }}>
                  {dayLabel(festDay(o.start))}, {timeLabel(o.start)}, {o.venue}
                </button>
              ))}
            </>
          ) : <span>No more screenings of this film.</span>}
          <button className="linkbtn" onClick={() => actions.setMissed(slug, false)}>Undo</button>
        </div>
      )}
    </div>
  );
}
