"use client";
import { useEffect, useMemo, useState } from "react";
import { BY_SLUG, FILMS } from "@/lib/data";
import { CATEGORIES, filled, type Winner, type Winners } from "@/lib/winners";

type Row = Winner & { film: string }; // film = what's typed in the film box

/**
 * Insights → Winners: fill in the awards as the closing ceremony announces them and press Publish; Home shows them to
 * everyone within about a minute. Starts from last year's categories; rename, add or remove any.
 */
export function WinnersTab({ H }: { H: Record<string, string> }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const byTitle = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of FILMS) if (!m.has(f.t.toLowerCase())) m.set(f.t.toLowerCase(), f.s);
    return m;
  }, []);

  useEffect(() => {
    fetch("/api/admin/winners/", { headers: H }).then((r) => r.json()).then((d: Winners) => {
      const items = d.items?.length ? d.items : [];
      const have = new Set(items.map((x) => x.c));
      const all: Winner[] = [...items, ...CATEGORIES.filter((c) => !have.has(c)).map((c) => ({ c }))];
      setRows(all.map((x) => ({ ...x, film: x.s ? BY_SLUG[x.s]?.t ?? "" : "" })));
      setAt(d.at);
    }).catch(() => setRows(CATEGORIES.map((c) => ({ c, film: "" }))));
  }, [H]);

  if (!rows) return <p className="note">Loading…</p>;
  const edit = (i: number, patch: Partial<Row>) => { setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))); setDirty(true); };
  const setFilm = (i: number, film: string) => {
    const s = byTitle.get(film.trim().toLowerCase());
    const r = rows[i];
    // a film from the programme links to its page; its director fills "Winner" if that's empty
    edit(i, { film, s, ...(s && !r.w ? { w: BY_SLUG[s].d.join(", ") } : {}) });
  };
  const publish = async () => {
    setBusy(true);
    const items = rows.map(({ film: _film, ...x }) => x);
    const r = await fetch("/api/admin/winners/", { method: "POST", headers: { ...H, "content-type": "application/json" }, body: JSON.stringify({ items }) });
    setBusy(false);
    if (r.ok) { const d = await r.json(); setAt(d.at); setDirty(false); }
    else alert("Couldn’t publish. Try again.");
  };
  const n = rows.filter(filled).length;

  return (
    <div className="winform">
      <p className="note">
        Fill in each award as it’s announced, then press Publish. Home shows the awards that have a film or a winner, in this order, to everyone within about a minute.
        Pick a film from the programme to link it to its page; for anything else, leave Film empty and write the title or name in Winner.
      </p>
      <datalist id="win-films">{FILMS.map((f) => <option key={f.s} value={f.t} />)}</datalist>
      {rows.map((r, i) => (
        <div key={i} className={`winrow${filled(r) ? " on" : ""}`}>
          <input value={r.c} onChange={(e) => edit(i, { c: e.target.value })} aria-label="Award" placeholder="Award" />
          <input value={r.film} onChange={(e) => setFilm(i, e.target.value)} list="win-films" aria-label="Film" placeholder="Film (from the programme)" />
          <input value={r.w ?? ""} onChange={(e) => edit(i, { w: e.target.value || undefined })} aria-label="Winner" placeholder="Winner: director, performer…" />
          <button className="chip press" aria-label={`Remove ${r.c}`} onClick={() => { setRows(rows.filter((_, j) => j !== i)); setDirty(true); }}>Remove</button>
          {r.film && <small className="winfilm">{r.s ? "Links to the film’s page" : "Not a film in the programme: check the title, or put it in Winner"}</small>}
        </div>
      ))}
      <span className="admin-actions">
        <button className="chip press" onClick={() => { setRows([...rows, { c: "", film: "" }]); setDirty(true); }}>Add an award</button>
        <button className="chip press primary" disabled={busy} onClick={publish}>{busy ? "Publishing…" : dirty ? `Publish (${n} filled)` : "Published"}</button>
      </span>
      <p className="note">{at ? `Last published ${new Date(at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}. ` : "Nothing published yet: Home says the winners are coming. "}{dirty && "You have changes that aren’t published."}</p>
    </div>
  );
}
