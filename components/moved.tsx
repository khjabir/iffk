"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BY_SLUG } from "@/lib/data";
import { BY_ID, CANCELLED, CHANGES, clashesWith, dayLabel, endOf, festDay, isAfterMidnight, screeningsOf, shortDate, sid, timeLabel, wasLabel } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import type { Screening } from "@/lib/types";

/** On a screening IFFK moved: says so, and where it used to be. On one IFFK's latest reservation page leaves out: says it's not confirmed. */
export function MovedTag({ s }: { s: Screening }) {
  const c = CHANGES[sid(s)];
  return (
    <>
      {c && <small className="movedtag"><b>Moved</b> Was {wasLabel(c)}</small>}
      {s.tbc && <small className="movedtag tbc"><b>Not confirmed</b> Missing from IFFK’s latest reservation page</small>}
    </>
  );
}

const SEEN_KEY = "iffk26.changesSeen"; // changes already shown to this person: "<screening id>|<when it changed>"
const when = (s: Screening) => `${dayLabel(festDay(s.start))}, ${timeLabel(s.start)}${isAfterMidnight(s.start) ? ` (${shortDate(s.start)})` : ""}`;

/**
 * Once per change: if a screening in your plan was moved by IFFK, say where it is now, what it now clashes with,
 * and to check a seat you reserved. Your plan already holds the new time (the screening keeps its id).
 * If one was cancelled, say so, what IFFK shows instead, and where else the film is still screening.
 */
export function ScheduleChangeNotice() {
  const list = useStore((st) => st.list);
  const [seen, setSeen] = useState<string[] | null>(null);
  useEffect(() => { try { setSeen(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); } catch { setSeen([]); } }, []);
  if (!seen) return null;
  const mine = Object.entries(list).filter(([, e]) => e.screening && e.pick !== "skip" && BY_ID[e.screening]);
  const hit = mine.map(([slug, e]) => ({ slug, e, c: CHANGES[e.screening!] })).filter((x) => x.c && BY_SLUG[x.slug] && !seen.includes(`${x.c.id}|${x.c.at}`));
  const gone = Object.entries(list)
    .filter(([, e]) => e.screening && e.pick !== "skip" && CANCELLED[e.screening])
    .map(([slug, e]) => ({ slug, e, c: CANCELLED[e.screening!] }))
    .filter((x) => BY_SLUG[x.slug] && !seen.includes(`${x.c.id}|${x.c.at}`));
  if (!hit.length && !gone.length) return null;
  const close = () => {
    const next = [...seen, ...hit.map((x) => `${x.c.id}|${x.c.at}`), ...gone.map((x) => `${x.c.id}|${x.c.at}`)];
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch {}
    setSeen(next);
  };
  const others = mine.map(([, e]) => BY_ID[e.screening!]);
  const n = hit.length + gone.length;
  const title = !gone.length
    ? (hit.length === 1 ? "A screening in your plan has moved" : `${hit.length} screenings in your plan have moved`)
    : !hit.length
      ? (gone.length === 1 ? "A screening in your plan was cancelled" : `${gone.length} screenings in your plan were cancelled`)
      : `${n} screenings in your plan have changed`;
  const now = Date.now();
  return (
    <div className="movenote big schedchange" role="alertdialog" aria-label="Schedule change in your plan">
      <b>{title}</b>
      {gone.map(({ slug, e, c }) => {
        const later = screeningsOf(slug).filter((o) => endOf(o) > now);
        const instead = c.instead && BY_SLUG[c.instead] ? BY_SLUG[c.instead].t : null;
        return (
          <p key={c.id}>
            <b>{BY_SLUG[slug].t}</b> on {wasLabel(c)} is cancelled{instead ? <> ({instead} screens in its place)</> : null}. It’s no longer in your plan.{" "}
            {later.length
              ? <>You can still catch it on {later.map((o) => `${when(o)} at ${o.venue}`).join(", or ")}: <Link prefetch={false} href={`/film/${slug}/`} onClick={close}>pick a screening</Link>.</>
              : <>It has no other screenings left.</>}
            {e.reserved && <> You marked a seat as reserved: check the official IFFK app.</>}
          </p>
        );
      })}
      {hit.map(({ slug, e, c }) => {
        const s = BY_ID[c.id];
        const clash = clashesWith(s, others.filter((o) => sid(o) !== c.id));
        return (
          <p key={c.id}>
            <b>{BY_SLUG[slug].t}</b> is now on <b>{when(s)} at {s.venue}</b>. It was {wasLabel(c)}. It’s updated in your plan.
            {clash.length > 0 && <> It now overlaps {clash.map((o) => BY_SLUG[o.slug]?.t).filter(Boolean).join(" and ")}.</>}
            {e.reserved && <> You marked a seat as reserved: check it in the official IFFK app.</>}
          </p>
        );
      })}
      <div className="moveacts">
        <Link prefetch={false} href="/list/?show=going" className="btn primary press" onClick={close}>See my plan</Link>
        <button className="btn quiet press" onClick={close}>OK</button>
      </div>
    </div>
  );
}
