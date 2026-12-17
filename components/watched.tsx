"use client";
import Link from "next/link";
import { useState } from "react";
import { actions, plannedShow, useStore } from "@/lib/store";
import { BY_ID, dayLabel, festDay, isAfterMidnight, screeningsOf, sid, timeLabel } from "@/lib/schedule";
import { toast } from "./ui";

const showLabel = (start: string, venue: string) => `${dayLabel(festDay(start))}, ${timeLabel(start)}${isAfterMidnight(start) ? " (after midnight)" : ""}, ${venue}`;

/** What you noted about a showing outside IFFK: free text ("-" = nothing noted); older notes were "YYYY-MM-DD|HH:MM|place". */
export function elsewhereLabel(v: string) {
  if (!v || v === "-") return "";
  if (!v.includes("|")) return v;
  const [d, t, place] = v.split("|");
  const date = d ? new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : "";
  const time = t ? timeLabel(`${d || "2026-12-11"}T${t}:00+05:30`) : "";
  return [place, date, time].filter(Boolean).join(", ");
}

/**
 * Where you saw a film you've marked Seen: at IFFK (which screening; filled in from your plan when you went) or
 * outside IFFK, with an optional note. One line that opens into two choices.
 */
export function WatchedPicker({ slug, title, compact }: { slug: string; title: string; /** inside the rating sheet: a lighter line */ compact?: boolean }) {
  const e = useStore((s) => s.list[slug]);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"iffk" | "outside">("iffk");
  const [note, setNote] = useState("");
  if (e?.pick !== "seen") return null;

  // "-" = you cleared it; with nothing said, your plan still says where (entries from before this existed)
  const id = e.watched === "-" ? undefined : e.watched ?? (!e.elsewhere ? plannedShow(e) : undefined);
  const at = id ? BY_ID[id] : undefined;
  const outside = !!e.elsewhere;
  const shows = screeningsOf(slug).filter((s) => Date.parse(s.start) <= Date.now()).reverse();
  const noted = outside ? elsewhereLabel(e.elsewhere!) : "";
  const summary = at ? <>Seen at IFFK: <b>{showLabel(at.start, at.venue)}</b></>
    : outside ? <>Seen outside IFFK{noted && <>: <b>{noted}</b></>}</>
    : <>Where did you see it?</>;
  const report = `/profile/?fb=problem&fbt=${encodeURIComponent(`Missing screening: ${title}. I saw it at IFFK on (day and time) at (venue), but that screening isn't in the app's schedule.`)}#feedback`;

  const toggle = () => {
    if (!open) { setMode(outside ? "outside" : "iffk"); setNote(noted); }
    setOpen(!open);
  };
  const pickOutside = () => {
    setMode("outside");
    if (!outside) { actions.setWatched(slug, { elsewhere: "-" }); toast("Saved: seen outside IFFK"); }
  };
  const saveNote = () => {
    const v = note.trim().replace(/\|/g, "/").slice(0, 120);
    if (v !== noted) actions.setWatched(slug, { elsewhere: v || "-" });
  };

  return (
    <div className={`watched${compact ? " compact" : ""}${open ? " open" : ""}`}>
      <div className="watched-line">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></svg>
        <span>{summary}</span>
        <button className="linkbtn press" aria-expanded={open} onClick={toggle}>{open ? "Done" : id || outside ? "Change" : "Add"}</button>
      </div>
      {open && (
        <div className="watched-pick">
          <div className="seg" role="group" aria-label="Where you saw it">
            <button aria-pressed={mode === "iffk"} onClick={() => setMode("iffk")}>At IFFK</button>
            <button aria-pressed={mode === "outside"} onClick={pickOutside}>Outside IFFK</button>
          </div>
          {mode === "iffk" ? (
            <>
              {shows.length ? (
                <div className="watched-shows" role="radiogroup" aria-label="IFFK screenings of this film">
                  {shows.map((s) => {
                    const on = id === sid(s);
                    return (
                      <button key={sid(s)} role="radio" aria-checked={on} className={`chip press${on ? " on" : ""}`}
                        onClick={() => { if (!on) { actions.setWatched(slug, { screening: sid(s) }); setOpen(false); toast("Saved where you saw it"); } }}>
                        {showLabel(s.start, s.venue)}
                      </button>
                    );
                  })}
                </div>
              ) : <p className="note">No IFFK screening of this film has happened yet.</p>}
              <p className="note watched-missing">Not listed? <Link href={report} prefetch={false} className="linkbtn">Report it</Link></p>
            </>
          ) : (
            <div className="watched-other">
              <input type="text" value={note} onChange={(ev) => setNote(ev.target.value)} onBlur={saveNote} maxLength={120} enterKeyHint="done"
                placeholder="Where or when, if you like (optional)" aria-label="Where or when you saw it (optional)"
                onKeyDown={(ev) => { if (ev.key === "Enter") { saveNote(); setOpen(false); } }} />
            </div>
          )}
          {(id || outside) && <button className="linkbtn press watched-clear" onClick={() => { actions.setWatched(slug, null); setOpen(false); toast("Cleared"); }}>Clear</button>}
        </div>
      )}
    </div>
  );
}
