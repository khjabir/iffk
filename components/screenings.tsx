"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BY_SLUG, SCHEDULE } from "@/lib/data";
import { BY_ID, VENUES, cancelledOf, clashesWith, dayLabel, festDay, isAfterMidnight, screeningsOf, shortDate, sid, timeLabel, wasLabel } from "@/lib/schedule";
import { actions, useStore } from "@/lib/store";
import { toast } from "./ui";
import { SeqDots } from "./seqdots";
import type { Screening } from "@/lib/types";
import { MovedTag } from "./moved";

/**
 * "Clashes with …": each clashing film links to its page, with its start time. Two picks clash when they overlap
 * anywhere from start to end (runtime plus 15 minutes to get between venues); see clashesWith in lib/schedule.
 */
export function ClashNote({ with: cl }: { with: Screening[] }) {
  if (!cl.length) return null;
  return (
    <span className="clash" role="note">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 10v4.5M12 17.5v.01" /></svg>
      <span>Clashes with{" "}
        {cl.map((c, i) => (
          <span key={sid(c)}>
            {i > 0 ? ", " : ""}
            <Link href={`/film/${c.slug}/`} prefetch={false} className="clashlink">{BY_SLUG[c.slug]?.t ?? c.slug}<span aria-hidden="true"> ›</span></Link>
            <span className="clashwhen"> {timeLabel(c.start)}</span>
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * Film page: every screening of this film, with "Go" to pick one. Picking one puts it on your schedule and adds the
 * film to your list if it isn't there yet. Clashes with your other picks are shown.
 */
export function FilmScreenings({ slug }: { slug: string }) {
  const list = useStore((s) => s.list);
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), []);
  if (!SCHEDULE.published) return null;
  const mine = screeningsOf(slug);
  const gone = cancelledOf(slug);
  const goneNotes = gone.map((c) => (
    <p key={c.id} className="note cancelnote"><b>Cancelled:</b> the {wasLabel(c)} screening.{c.instead && BY_SLUG[c.instead] ? <> IFFK is showing <Link prefetch={false} href={`/film/${c.instead}/`}>{BY_SLUG[c.instead].t}</Link> in its place.</> : null}</p>
  ));
  if (!mine.length) return (
    <section className="block screenings">
      <h2>Screenings</h2>
      {gone.length ? goneNotes : <p className="note">No screenings announced yet. This film isn’t in IFFK’s published schedule; we’ll add its times here if it’s scheduled later.</p>}
    </section>
  );
  const chosenId = list[slug]?.screening;
  const chosen = Object.entries(list).map(([s, e]) => (s !== slug && e.screening ? BY_ID[e.screening] : null)).filter(Boolean) as NonNullable<(typeof BY_ID)[string]>[];
  return (
    <section className="block screenings">
      <h2>Screenings</h2>
      <ul>
        {mine.map((s) => {
          const on = chosenId === sid(s);
          const past = now > 0 && Date.parse(s.start) < now;
          const cl = clashesWith(s, chosen);
          const v = VENUES[s.venue];
          return (
            <li key={sid(s)} className={`${on ? "on" : ""}${past ? " past" : ""}`}>
              <div className="when">
                <b>{dayLabel(festDay(s.start))}</b>
                <span>{timeLabel(s.start)}{isAfterMidnight(s.start) ? <small className="late"> ({shortDate(s.start)})</small> : null}</span>
                <SeqDots s={s} />
              </div>
              <div className="where">
                {v?.map ? <a href={v.map} target="_blank" rel="noopener">{s.venue}</a> : <span>{s.venue}</span>}
                {v?.area && <small>{v.area}</small>}
                {s.note && <small className="snote">{s.note}</small>}
                <MovedTag s={s} />
                <ClashNote with={cl} />
                {on && !past && (
                  <button className={`linkbtn press reservelink${list[slug]?.reserved === sid(s) ? " on" : ""}`}
                    onClick={() => { const r = list[slug]?.reserved === sid(s); actions.setReserved(slug, !r); toast(r ? "Marked as not reserved" : "Seat reserved. See you there!"); }}>
                    {list[slug]?.reserved === sid(s) ? "✓ Seat reserved" : "Reserved a seat? Mark it"}
                  </button>
                )}
              </div>
              <button className={`chip press ${on ? "on" : ""}`} disabled={past && !on} aria-pressed={on}
                onClick={() => {
                  actions.setScreening(slug, on ? undefined : sid(s)); // also adds the film to Must see if it isn't on your list
                  toast(on ? "Removed from your schedule" : `On your schedule: ${dayLabel(festDay(s.start))}, ${timeLabel(s.start)}`);
                }}>
                {on ? "Going" : past ? "Over" : "Go"}
              </button>
            </li>
          );
        })}
      </ul>
      {goneNotes}
      <p className="note" style={{ marginTop: 8 }}>Times from the official IFFK schedule. <Link prefetch={false} href="/schedule/">See the full schedule</Link></p>
    </section>
  );
}
