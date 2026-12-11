"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { learn, loadTasteExtra, match, tasteIsSet, type Extra, type Match } from "@/lib/taste";
import { BY_SLUG } from "@/lib/data";
import type { IndexFilm } from "@/lib/types";

let EXTRA: Record<string, Extra> | null = null;

/** Returns a scorer for films, or null-returning scorer when there is nothing to go on yet. */
export function useMatcher() {
  const taste = useStore((s) => s.taste ?? null);
  const list = useStore((s) => s.list);
  const [extra, setExtra] = useState(EXTRA);
  const active = tasteIsSet(taste) || (taste?.learn !== false && Object.entries(list).some(([k, e]) => BY_SLUG[k] && (e.pick !== "seen" || e.stars)));
  useEffect(() => {
    if (active && !extra) loadTasteExtra().then((x) => { EXTRA = x; setExtra(x); });
  }, [active, extra]);
  const learned = useMemo(() => (active ? learn(list, extra) : null), [active, list, extra]);
  const score = useCallback((f: IndexFilm): Match | null => (active ? match(f, taste, learned, extra?.[f.s]) : null), [active, taste, learned, extra]);
  return { score, active, tasteSet: tasteIsSet(taste) };
}

export function MatchChip({ f }: { f: IndexFilm }) {
  const { score } = useMatcher();
  const m = score(f);
  if (!m) return null;
  return <span className={`fact match m${tier(m.pct)}`}>{m.pct}% match</span>;
}

export const tier = (p: number) => (p >= 80 ? 3 : p >= 63 ? 2 : p >= 42 ? 1 : 0);

function Ring({ pct }: { pct: number }) {
  const r = 26, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 64 64" width={64} height={64} className={`ring m${tier(pct)}`} aria-hidden="true">
      <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="track" />
      <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round" className="val"
        strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 32 32)" />
      <text x="32" y="37" textAnchor="middle" className="num">{pct}</text>
    </svg>
  );
}

/** Film page block: how well this film fits the person's taste, and why. */
export function MatchPanel({ slug }: { slug: string }) {
  const { score, active } = useMatcher();
  const [open, setOpen] = useState(false);
  const f = BY_SLUG[slug];
  if (!f) return null;
  if (!active) {
    return (
      <Link href="/taste/" className="matchcta press" prefetch={false}>
        <b>Will you like it?</b>
        <span>Tell the app your languages, genres, directors and more to see a match score on every film.</span>
      </Link>
    );
  }
  const m = score(f);
  if (!m) return null;
  const pros = m.reasons.filter((r) => r.sign > 0);
  const cons = m.reasons.filter((r) => r.sign < 0);
  const shown = open ? m.reasons : [...pros.slice(0, 3), ...cons.slice(0, 2)];
  return (
    <section className="matchpanel" aria-label={`${m.pct}% match: ${m.label}`}>
      <div className="mp-head">
        <Ring pct={m.pct} />
        <div>
          <b>{m.label}</b>
          <small>{m.basis === "list" ? "Based on the films on your list" : m.basis === "both" ? "Based on your taste and your list" : "Based on your taste"}</small>
        </div>
        <Link href="/taste/" className="linkbtn press" prefetch={false}>Edit taste</Link>
      </div>
      {shown.length > 0 ? (
        <ul className="mp-reasons">
          {shown.map((r, i) => <li key={i} className={r.sign > 0 ? "pro" : "con"}>{r.text}</li>)}
        </ul>
      ) : <p className="note">{m.basis === "list" ? "Nothing you’ve picked or rated so far relates to this film." : "Nothing in your taste touches this film either way."}</p>}
      {m.reasons.length > shown.length && <button className="linkbtn press" onClick={() => setOpen(true)}>All {m.reasons.length} reasons</button>}
    </section>
  );
}
