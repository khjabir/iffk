"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BY_SLUG } from "@/lib/data";
import { BY_ID, CHANGES, clashesWith, dayLabel, festDay, isAfterMidnight, shortDate, sid, timeLabel, wasLabel } from "@/lib/schedule";
import { useStore } from "@/lib/store";
import type { Screening } from "@/lib/types";

/** On a screening IFFK moved: says so, and where it used to be. */
export function MovedTag({ s }: { s: Screening }) {
  const c = CHANGES[sid(s)];
  return c ? <small className="movedtag"><b>Moved</b> Was {wasLabel(c)}</small> : null;
}

const SEEN_KEY = "iffk26.changesSeen"; // changes already shown to this person: "<screening id>|<when it changed>"
const when = (s: Screening) => `${dayLabel(festDay(s.start))}, ${timeLabel(s.start)}${isAfterMidnight(s.start) ? ` (${shortDate(s.start)})` : ""}`;

/**
 * Once per change: if a screening in your plan was moved by IFFK, say where it is now, what it now clashes with,
 * and to check a seat you reserved. Your plan already holds the new time (the screening keeps its id).
 */
export function ScheduleChangeNotice() {
  const list = useStore((st) => st.list);
  const [seen, setSeen] = useState<string[] | null>(null);
  useEffect(() => { try { setSeen(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); } catch { setSeen([]); } }, []);
  if (!seen) return null;
  const mine = Object.entries(list).filter(([, e]) => e.screening && e.pick !== "skip" && BY_ID[e.screening]);
  const hit = mine.map(([slug, e]) => ({ slug, e, c: CHANGES[e.screening!] })).filter((x) => x.c && BY_SLUG[x.slug] && !seen.includes(`${x.c.id}|${x.c.at}`));
  if (!hit.length) return null;
  const close = () => {
    const next = [...seen, ...hit.map((x) => `${x.c.id}|${x.c.at}`)];
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch {}
    setSeen(next);
  };
  const others = mine.map(([, e]) => BY_ID[e.screening!]);
  return (
    <div className="movenote big schedchange" role="alertdialog" aria-label="Schedule change in your plan">
      <b>{hit.length === 1 ? "A screening in your plan has moved" : `${hit.length} screenings in your plan have moved`}</b>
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
