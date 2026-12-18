"use client";
import { useMemo, useState } from "react";
import { BY_SLUG } from "@/lib/data";
import { BY_ID, timeLabel } from "@/lib/schedule";
import { fmtStars } from "@/lib/stars";
import { plannedShow, useStore, type Entry } from "@/lib/store";
import { track } from "@/lib/track";
import type { IndexFilm } from "@/lib/types";
import { elsewhereLabel } from "./watched";
import { Sheet, toast } from "./ui";

/**
 * My festival → Seen → Download: the films you've seen as a spreadsheet (.csv, opens in Excel or Google Sheets) or a
 * plain text list, in the order you watched them, with the date, show time and theatre. A few optional columns;
 * everything is made on the phone.
 */

type Col = { key: string; label: string; on: boolean; get: (r: R) => string };
type R = { f: IndexFilm; e: Entry; start?: string; venue?: string; outside?: string };

/** "Fri 11 Dec 2026": the calendar date the show started (a 2 AM show is on the next day's date) */
const dateOf = (iso: string) => {
  const part = (o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString("en-IN", { ...o, timeZone: "Asia/Kolkata" });
  return `${part({ weekday: "short" })} ${part({ day: "numeric" })} ${part({ month: "short" })} ${part({ year: "numeric" })}`;
};
const runtime = (m?: number | null) => (m ? `${Math.floor(m / 60) ? `${Math.floor(m / 60)}h ` : ""}${m % 60}m`.trim() : "");

const COLUMNS: Col[] = [
  { key: "date", label: "Date", on: true, get: (r) => (r.start ? dateOf(r.start) : "") },
  { key: "time", label: "Show time", on: true, get: (r) => (r.start ? timeLabel(r.start) : "") },
  { key: "theatre", label: "Theatre", on: true, get: (r) => r.venue ?? (r.outside !== undefined ? ["Outside IFFK", r.outside].filter(Boolean).join(": ") : "") },
  { key: "director", label: "Director", on: false, get: (r) => r.f.d.join(", ") },
  { key: "country", label: "Country", on: false, get: (r) => r.f.c.join(", ") },
  { key: "language", label: "Language", on: false, get: (r) => r.f.l.join(", ") },
  { key: "runtime", label: "Running time", on: false, get: (r) => runtime(r.f.rt) },
  { key: "rating", label: "My rating", on: false, get: (r) => (r.e.stars ? `${fmtStars(r.e.stars)}/5` : "") },
];

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function save(name: string, body: string, type: string) {
  const blob = new Blob([body], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function ExportSeen({ open, onClose }: { open: boolean; onClose: () => void }) {
  const list = useStore((s) => s.list);
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(COLUMNS.map((c) => [c.key, c.on])));
  const [outside, setOutside] = useState(true);

  // in the order watched: films with a known screening by its start, then the rest in the order you marked them
  const rows = useMemo(() => {
    const all: R[] = Object.entries(list).filter(([s, e]) => e.pick === "seen" && BY_SLUG[s]).map(([s, e]) => {
      const id = e.watched && e.watched !== "-" ? e.watched : !e.watched && !e.elsewhere ? plannedShow(e) : undefined;
      const sc = id ? BY_ID[id] : undefined;
      return { f: BY_SLUG[s], e, start: sc?.start, venue: sc?.venue, outside: e.elsewhere ? elsewhereLabel(e.elsewhere) : undefined };
    });
    return all.sort((a, b) => (a.start && b.start ? Date.parse(a.start) - Date.parse(b.start) : a.start ? -1 : b.start ? 1 : (a.e.added ?? 0) - (b.e.added ?? 0)));
  }, [list]);
  const shown = rows.filter((r) => outside || r.outside === undefined);
  const cols = COLUMNS.filter((c) => on[c.key]);
  const nOutside = rows.filter((r) => r.outside !== undefined).length;
  const unknown = shown.filter((r) => !r.start && r.outside === undefined).length;

  const csv = () => {
    const head = ["#", "Film", ...cols.map((c) => c.label)];
    const lines = shown.map((r, i) => [String(i + 1), r.f.t, ...cols.map((c) => c.get(r))].map(csvCell).join(","));
    // the BOM makes Excel read the accents and Malayalam titles correctly
    save("My IFFK 2026 films.csv", "\ufeff" + [head.join(","), ...lines].join("\r\n"), "text/csv;charset=utf-8");
    track("export", null, "csv"); toast("Saved: My IFFK 2026 films.csv");
  };
  const txt = () => {
    const lines = shown.map((r, i) => `${i + 1}. ${[r.f.t, ...cols.map((c) => c.get(r))].filter(Boolean).join("  ·  ")}`);
    save("My IFFK 2026 films.txt", `My IFFK 2026: ${shown.length} ${shown.length === 1 ? "film" : "films"}\n\n${lines.join("\n")}\n`, "text/plain;charset=utf-8");
    track("export", null, "txt"); toast("Saved: My IFFK 2026 films.txt");
  };

  return (
    <Sheet open={open} onClose={onClose} title="Download my films">
      <div className="export">
        <p className="note">{shown.length} {shown.length === 1 ? "film" : "films"}, in the order you watched them.</p>

        <div className="export-table" role="table" aria-label="What the download looks like">
          <div role="row" className="export-head"><span role="columnheader">Film</span>{cols.map((c) => <span key={c.key} role="columnheader">{c.label}</span>)}</div>
          {shown.slice(0, 4).map((r) => (
            <div role="row" key={r.f.s}><span role="cell">{r.f.t}</span>{cols.map((c) => <span key={c.key} role="cell">{c.get(r) || "–"}</span>)}</div>
          ))}
          {shown.length > 4 && <div role="row" className="export-more"><span role="cell">and {shown.length - 4} more</span></div>}
        </div>

        <p className="export-h">Include</p>
        <div className="export-chips">
          {COLUMNS.map((c) => (
            <button key={c.key} role="checkbox" aria-checked={on[c.key]} className={`chip press${on[c.key] ? " on" : ""}`} onClick={() => setOn({ ...on, [c.key]: !on[c.key] })}>{c.label}</button>
          ))}
          {nOutside > 0 && <button role="checkbox" aria-checked={outside} className={`chip press${outside ? " on" : ""}`} onClick={() => setOutside(!outside)}>Films seen outside IFFK ({nOutside})</button>}
        </div>
        {unknown > 0 && on.date && <p className="note">{unknown} {unknown === 1 ? "film has" : "films have"} no date or theatre yet. Add where you saw {unknown === 1 ? "it" : "them"} on the film’s page.</p>}

        <p className="export-h">Download as</p>
        <div className="export-acts">
          <button className="btn primary press" onClick={csv} disabled={!shown.length}>Spreadsheet</button>
          <button className="btn quiet press" onClick={txt} disabled={!shown.length}>Text list</button>
        </div>
        <p className="note export-foot">The spreadsheet opens in Excel, Numbers or Google Sheets.</p>
      </div>
    </Sheet>
  );
}
