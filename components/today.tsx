"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BY_SLUG } from "@/lib/data";
import { VENUES, endOf, festDay, isAfterMidnight, screeningsIn, sid, timeLabel, todayFestDay, windowHref, SCREENINGS } from "@/lib/schedule";
import { actions, useStore } from "@/lib/store";
import { track } from "@/lib/track";
import { useGoing } from "./going";
import { StarPicker, rateFeedback } from "./rate";
import dynamic from "next/dynamic";
import { hoursLabel, useRecap } from "@/lib/recapdata";
// the picture maker and the review sheet load only when opened, so Home stays light
const RecapSheet = dynamic(() => import("./recap").then((m) => m.RecapSheet), { ssr: false });
const TakeSheet = dynamic(() => import("./take").then((m) => m.TakeSheet), { ssr: false });
import { Poster, toast } from "./ui";

/**
 * The top of Home during the festival, built from your own plan:
 *  - "How was it?" for screenings you planned that have ended and aren't rated yet: one tap on the stars
 *  - your next screening (or the one on now) with time, venue, a countdown and directions
 *  - when nothing of yours is on soon, the films starting in the next two hours
 *  - your festival so far as one picture to share (from the third film you've seen, and on the last day)
 */

const LATER_KEY = "iffk26.askLater"; // screenings you said "Not now" to: not asked again on Home (My festival still asks)
const ASK_FOR_MS = 36 * 3600_000; // how long after a show Home keeps asking
const SOON_MS = 2 * 3600_000;

function readLater(): Record<string, 1> { try { return JSON.parse(localStorage.getItem(LATER_KEY) || "{}"); } catch { return {}; } }

const until = (ms: number) => {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return h < 4 ? `in ${h} h${r ? ` ${r} min` : ""}` : "";
};

export function FestivalNow() {
  const items = useGoing();
  const list = useStore((s) => s.list);
  const reviews = useStore((s) => s.me?.reviews);
  const learning = useStore((s) => s.taste?.learn !== false);
  const recap = useRecap();
  const [now, setNow] = useState(0);
  const [later, setLater] = useState<Record<string, 1>>({});
  const [take, setTake] = useState<string | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);
  useEffect(() => {
    setNow(Date.now()); setLater(readLater());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return null;

  const today = todayFestDay(now);
  const days = [...new Set(SCREENINGS.map((s) => festDay(s.start)))].sort();
  const lastDay = days[days.length - 1];
  const over = !today && !!lastDay && now > Date.parse(`${lastDay}T12:00:00+05:30`);
  const doneAt = (x: (typeof items)[number]) => { const rt = BY_SLUG[x.slug]?.rt; return rt ? Date.parse(x.s.start) + rt * 60000 : endOf(x.s); };

  // planned shows that have ended, newest first, until rated, marked missed or put off
  const toRate = items.filter((x) => {
    const d = doneAt(x), e = list[x.slug];
    return d < now && now - d < ASK_FOR_MS && !e?.stars && e?.missed !== sid(x.s) && !later[sid(x.s)];
  }).reverse();
  const ask = toRate[0];

  const next = items.find((x) => doneAt(x) > now && Date.parse(x.s.start) - now < 20 * 3600_000);
  const then = next && items.find((x) => x !== next && Date.parse(x.s.start) > Date.parse(next.s.start) && festDay(x.s.start) === festDay(next.s.start));
  const nextFar = !next || Date.parse(next.s.start) - now > 3 * 3600_000;
  const planned = new Set(items.map((x) => x.slug));
  const soonW = { from: now, to: now + SOON_MS, fit: false };
  const soon = today && nextFar ? screeningsIn(today, soonW, planned).filter((s) => Date.parse(s.start) >= now) : [];

  const seenN = recap.films.length;
  const showRecap = seenN > 0 && (seenN >= 3 || today === lastDay || over);
  // before anything is marked Seen: a glimpse of the pictures your list and plan already make
  const listed = Object.values(list).filter((e) => e.pick === "must" || e.pick === "maybe");
  const listFilms = Object.entries(list).filter(([slug, e]) => (e.pick === "must" || e.pick === "maybe") && BY_SLUG[slug]).map(([slug]) => BY_SLUG[slug]);
  const showGlimpse = !showRecap && (listed.length > 0 || items.length > 0) && (!!today || over);
  if (!ask && !next && !soon.length && !showRecap && !showGlimpse) return null;

  const putOff = (id: string) => {
    const l = { ...readLater(), [id]: 1 as const };
    try { localStorage.setItem(LATER_KEY, JSON.stringify(l)); } catch {}
    setLater(l);
  };

  return (
    <section className="nowblock" aria-label="Your festival now">
      {ask && (() => {
        const f = BY_SLUG[ask.slug], e = list[ask.slug], id = sid(ask.s);
        return (
          <div className="nowcard ask">
            <Link href={`/film/${ask.slug}/`} prefetch={false}><Poster f={f} width={52} noMark /></Link>
            <div className="nowmain">
              <small className="nowlabel">{e?.pick === "seen" ? "How was it?" : "Did you see it? Tap the stars"}</small>
              <b>{f.t}</b>
              <small className="nowmeta">{timeLabel(ask.s.start)}{isAfterMidnight(ask.s.start) ? " (after midnight)" : ""}, {ask.s.venue}</small>
              <StarPicker value={0} size={28} showLabel={false} onChange={(n) => {
                const first = !e?.note?.trim() && !reviews?.[ask.slug];
                actions.setStars(ask.slug, n);
                track("homecard", ask.slug, "rate", n);
                if (first) setTake(ask.slug); else toast(rateFeedback(n, learning));
              }} />
              <div className="nowacts">
                {e?.pick !== "seen" && <button className="chip press" onClick={() => { actions.setMissed(ask.slug, true); track("homecard", ask.slug, "missed"); toast("Marked as missed. It stays on your list, so you can pick another showing."); }}>I missed it</button>}
                <button className="linkbtn press" onClick={() => { putOff(id); track("homecard", ask.slug, "later"); }}>Not now</button>
                {toRate.length > 1 && <small className="nowmore">{toRate.length - 1} more to rate</small>}
              </div>
            </div>
          </div>
        );
      })()}

      {next && (() => {
        const f = BY_SLUG[next.slug], st = Date.parse(next.s.start), live = st <= now, v = VENUES[next.s.venue];
        const reserved = list[next.slug]?.reserved === sid(next.s);
        const sameDay = festDay(next.s.start) === today;
        const when = live ? `On now, till ${timeLabel(new Date(doneAt(next)).toISOString())}`
          : until(st - now) ? `Next up, ${until(st - now)}` : sameDay ? "Next up today" : "Next up tomorrow";
        return (
          <div className={`nowcard next${live ? " live" : ""}`}>
            <Link href={`/film/${next.slug}/`} prefetch={false} onClick={() => track("homecard", next.slug, "next")}><Poster f={f} width={52} noMark /></Link>
            <Link href={`/film/${next.slug}/`} prefetch={false} className="nowmain" onClick={() => track("homecard", next.slug, "next")}>
              <small className="nowlabel">{when}</small>
              <b>{f.t}</b>
              <small className="nowmeta">{timeLabel(next.s.start)}{isAfterMidnight(next.s.start) ? " (after midnight)" : ""}, {next.s.venue}{v?.area ? `, ${v.area}` : ""}{live ? "" : reserved ? "  ·  Seat reserved" : "  ·  Not reserved yet"}</small>
              {then && <small className="nowthen">Then {BY_SLUG[then.slug].t} at {timeLabel(then.s.start)}</small>}
            </Link>
            {v?.map && <a className="chip press nowmap" href={v.map} target="_blank" rel="noopener" onClick={() => track("homecard", next.slug, "map")}>Directions</a>}
          </div>
        );
      })()}

      {soon.length > 0 && today && (
        <Link href={windowHref(today, soonW)} prefetch={false} className="nowcard soon press" onClick={() => track("homecard", null, "soon")}>
          <div className="nowthumbs" aria-hidden>
            {[...new Set(soon.map((s) => s.slug))].slice(0, 3).map((slug) => <Poster key={slug} f={BY_SLUG[slug]} width={34} noMark />)}
          </div>
          <div className="nowmain">
            <small className="nowlabel">{next ? "Before your next film" : "Nothing planned right now?"}</small>
            <b>{soon.length} {soon.length === 1 ? "film starts" : "films start"} in the next 2 hours</b>
            <small className="nowmeta">{[...new Set(soon.map((s) => BY_SLUG[s.slug]?.t))].slice(0, 2).join(", ")}{soon.length > 2 ? " and more" : ""}</small>
          </div>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
        </Link>
      )}

      {showRecap && (
        <button className="nowcard recap press" onClick={() => { setRecapOpen(true); track("homecard", null, "recap"); }}>
          <div className="nowthumbs" aria-hidden>{recap.films.slice(0, 3).map((f) => <Poster key={f.s} f={f} width={34} noMark />)}</div>
          <div className="nowmain">
            <small className="nowlabel">{over || today === lastDay ? "Your IFFK 2026 in one picture" : "Your IFFK 2026 so far"}</small>
            <b>{seenN} {seenN === 1 ? "film" : "films"}, {hoursLabel(recap.minutes)} of cinema, {recap.countries} {recap.countries === 1 ? "country" : "countries"}</b>
            <small className="nowmeta">Make a picture to share</small>
          </div>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
        </button>
      )}

      {showGlimpse && (
        <button className="nowcard recap glimpse press" onClick={() => { setRecapOpen(true); track("homecard", null, "glimpse"); }}>
          <div className="nowthumbs" aria-hidden>{(listFilms.length ? listFilms : items.map((x) => BY_SLUG[x.slug])).slice(0, 3).map((f) => <Poster key={f.s} f={f} width={34} noMark />)}</div>
          <div className="nowmain">
            <small className="nowlabel">New: share your IFFK</small>
            <b>Turn your list and plan into a story</b>
            <small className="nowmeta">Mark films as Seen to unlock your festival recap</small>
          </div>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m9 6 6 6-6 6" /></svg>
        </button>
      )}

      {take && <TakeSheet slug={take} title={BY_SLUG[take]?.t ?? ""} open onClose={() => setTake(null)} />}
      {recapOpen && <RecapSheet open onClose={() => setRecapOpen(false)} />}
    </section>
  );
}
