"use client";
import Link from "next/link";
import { useState } from "react";
import { actions, plannedShow, useStore } from "@/lib/store";
import { BY_ID, dayLabel, festDay, isAfterMidnight, screeningsOf, sid, timeLabel } from "@/lib/schedule";
import { toast } from "./ui";

const showLabel = (start: string, venue: string) => `${dayLabel(festDay(start))}, ${timeLabel(start)}${isAfterMidnight(start) ? " (after midnight)" : ""}, ${venue}`;

/** "YYYY-MM-DD|HH:MM|place" as you'd say it: "14 Dec, 6:30 PM, Kairali, Thrissur". */
export function elsewhereLabel(v: string) {
  const [d, t, place] = v.split("|");
  const date = d ? new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : "";
  const time = t ? timeLabel(`${d || "2026-12-11"}T${t}:00+05:30`) : "";
  return [date, time, place].filter(Boolean).join(", ");
}

const todayIST = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

/**
 * Where you saw a film you've marked Seen. Filled in from your plan when you mark it seen after going; otherwise pick
 * one of its IFFK screenings, report one that's missing from the schedule, or note a showing outside the festival.
 */
export function WatchedPicker({ slug, title, compact }: { slug: string; title: string; /** inside the rating sheet: a lighter line */ compact?: boolean }) {
  const e = useStore((s) => s.list[slug]);
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [place, setPlace] = useState("");
  if (e?.pick !== "seen") return null;

  // "-" = you cleared it; with nothing said, your plan still says where (entries from before this existed)
  const id = e.watched === "-" ? undefined : e.watched ?? (!e.elsewhere ? plannedShow(e) : undefined);
  const at = id ? BY_ID[id] : undefined;
  const now = Date.now();
  const shows = screeningsOf(slug).filter((s) => Date.parse(s.start) <= now).reverse();
  const summary = at ? <>Seen at IFFK: <b>{showLabel(at.start, at.venue)}</b></>
    : e.elsewhere ? <>Seen outside IFFK: <b>{elsewhereLabel(e.elsewhere)}</b></>
    : <>Where did you see it?</>;
  const report = `/profile/?fb=problem&fbt=${encodeURIComponent(`Missing screening: ${title}. I saw it at IFFK on (day and time) at (venue), but that screening isn't in the app's schedule.`)}#feedback`;

  const openOther = () => {
    const [d, t, p] = (e.elsewhere ?? "").split("|");
    setDate(d || todayIST()); setTime(t || ""); setPlace(p || ""); setOther(true);
  };
  const saveOther = () => {
    if (!place.trim()) { toast("Add where you saw it"); return; }
    actions.setWatched(slug, { elsewhere: [date, time, place.trim().replace(/\|/g, "/")].join("|") });
    setOther(false); setOpen(false); toast("Saved where you saw it");
  };

  return (
    <div className={`watched${compact ? " compact" : ""}${open ? " open" : ""}`}>
      <div className="watched-line">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></svg>
        <span>{summary}</span>
        <button className="linkbtn press" aria-expanded={open} onClick={() => { setOpen(!open); setOther(false); }}>{open ? "Done" : id || e.elsewhere ? "Change" : "Add"}</button>
      </div>
      {open && (
        <div className="watched-pick">
          <p className="watched-h">At IFFK</p>
          {shows.length ? (
            <div className="watched-shows" role="radiogroup" aria-label="IFFK screenings of this film">
              {shows.map((s) => {
                const on = id === sid(s);
                return (
                  <button key={sid(s)} role="radio" aria-checked={on} className={`chip press${on ? " on" : ""}`}
                    onClick={() => { actions.setWatched(slug, on ? null : { screening: sid(s) }); if (!on) { setOpen(false); toast("Saved where you saw it"); } }}>
                    {showLabel(s.start, s.venue)}
                  </button>
                );
              })}
            </div>
          ) : <p className="note">No IFFK screening of this film has happened yet.</p>}
          <p className="note watched-missing">Screening not listed? <Link href={report} prefetch={false} className="linkbtn">Report it</Link> and we’ll fix the schedule.</p>

          <p className="watched-h">Somewhere else</p>
          {!other ? (
            <button className={`chip press${e.elsewhere ? " on" : ""}`} onClick={openOther}>{e.elsewhere ? `Edit: ${elsewhereLabel(e.elsewhere)}` : "Another theatre, date or time"}</button>
          ) : (
            <div className="watched-other">
              <label><span>Date</span><input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} /></label>
              <label><span>Time</span><input type="time" value={time} onChange={(ev) => setTime(ev.target.value)} /></label>
              <label className="wide"><span>Where</span><input type="text" value={place} onChange={(ev) => setPlace(ev.target.value)} maxLength={120} placeholder="Theatre and town, e.g. Kairali, Thrissur" enterKeyHint="done"
                onKeyDown={(ev) => { if (ev.key === "Enter") saveOther(); }} /></label>
              <div className="watched-acts">
                <button className="btn primary press" onClick={saveOther}>Save</button>
                <button className="linkbtn press" onClick={() => setOther(false)}>Cancel</button>
              </div>
            </div>
          )}
          {(id || e.elsewhere) && <button className="linkbtn press watched-clear" onClick={() => { actions.setWatched(slug, null); toast("Cleared"); }}>Clear where I saw it</button>}
        </div>
      )}
    </div>
  );
}
