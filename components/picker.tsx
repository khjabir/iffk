"use client";
import { useMemo, useState } from "react";
import { I } from "./icons";
import { Sheet } from "./ui";

export type PickerItem = { value: string; label: string; sub?: string; count?: number };
export type PickerGroup = { label?: string; all?: PickerItem; items: PickerItem[] };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * A searchable list in a bottom sheet: a search box on top, then groups of options (each group can have an
 * "All of …" option). Used for venues and sections on the schedule.
 */
export function PickerSheet({ open, onClose, title, placeholder, allLabel, groups, value, onPick }: {
  open: boolean; onClose: () => void; title: string; placeholder: string; allLabel: string;
  groups: PickerGroup[]; value: string; onPick: (v: string) => void;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const n = norm(q.trim());
    if (!n) return groups;
    return groups
      .map((g) => ({ ...g, all: g.all && norm(`${g.label ?? ""} ${g.all.label}`).includes(n) ? g.all : undefined,
        items: g.items.filter((it) => norm(`${it.label} ${it.sub ?? ""} ${g.label ?? ""}`).includes(n)) }))
      .filter((g) => g.all || g.items.length);
  }, [q, groups]);
  const pick = (v: string) => { onPick(v); setQ(""); onClose(); };
  const Opt = ({ it, indent }: { it: PickerItem; indent?: boolean }) => (
    <button className={`pickopt press${indent ? " indent" : ""}${it.count === 0 ? " none" : ""}`} aria-pressed={value === it.value} onClick={() => pick(it.value)}>
      <span><b>{it.label}</b>{it.sub && <small>{it.sub}</small>}</span>
      {it.count != null && <em>{it.count ? it.count : "none"}</em>}
      {value === it.value && <span className="tick"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>}
    </button>
  );
  return (
    <Sheet open={open} onClose={() => { setQ(""); onClose(); }} title={title}>
      <div className="picker">
        <label className="searchbox">
          <I.search />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} enterKeyHint="search" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
          {q && <button aria-label="Clear search" onClick={() => setQ("")} style={{ width: 20, height: 20, color: "var(--kasavu-dim)" }}><I.x /></button>}
        </label>
        <div className="pickopts">
          {!q.trim() && <Opt it={{ value: "", label: allLabel }} />}
          {shown.map((g, i) => (
            <div key={g.label ?? i} className="pickgroup">
              {g.label && <h3>{g.label}</h3>}
              {g.all && <Opt it={g.all} />}
              {g.items.map((it) => <Opt key={it.value} it={it} indent={!!g.all} />)}
            </div>
          ))}
          {!shown.length && <p className="note" style={{ padding: "16px 0" }}>Nothing matches “{q}”.</p>}
        </div>
      </div>
    </Sheet>
  );
}
