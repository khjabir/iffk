"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BY_SLUG } from "@/lib/data";
import { backendEnabled, track } from "@/lib/track";
import { filled, type Winners } from "@/lib/winners";
import { Poster } from "./ui";

let cache: Promise<Winners | null> | null = null;
let fetchedAt = 0;
/** one request per minute at most (the answer is cached at the edge for a minute anyway) */
function load(): Promise<Winners | null> {
  if (!cache || Date.now() - fetchedAt > 60e3) {
    fetchedAt = Date.now();
    cache = backendEnabled().then((on) => (on ? fetch("/api/winners/").then((r) => (r.ok ? r.json() : null)) : null)).catch(() => null);
  }
  return cache;
}

/**
 * Home: IFFK 2026's award winners, as they're entered on the insights page during the closing ceremony.
 * Until the first is in, a short note that they're coming; then each award with its film (linked when it's in the
 * programme) and who won, the Suvarna Chakoram set larger.
 */
export function WinnersSection() {
  const [doc, setDoc] = useState<Winners | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    load().then((d) => { if (live) setDoc(d); });
    return () => { live = false; };
  }, []);
  if (doc === undefined || doc === null) return null; // loading, or no server: nothing rather than a gap
  const won = doc.items.filter(filled);

  return (
    <section className="winners" aria-labelledby="winners-h">
      <div className="shelf-head"><h2 id="winners-h">IFFK 2026 winners</h2></div>
      {!won.length ? (
        <div className="winners-soon">
          <Laurel />
          <p><b>Coming at the closing ceremony</b>The Suvarna Chakoram and the other awards will appear here as they’re announced.</p>
        </div>
      ) : (
        <ol className="winners-list">
          {won.map((x, i) => {
            const f = x.s ? BY_SLUG[x.s] : undefined;
            const body = (
              <>
                {f ? <span className="winners-poster"><Poster f={f} width={i === 0 ? 92 : 64} noMark /></span> : <span className="winners-poster none"><Laurel /></span>}
                <span className="winners-text">
                  <small>{x.c}</small>
                  <b>{f?.t ?? x.w}</b>
                  {f && x.w && <span>{x.w}</span>}
                  {x.n && <span className="winners-note">{x.n}</span>}
                </span>
              </>
            );
            return (
              <li key={i} className={i === 0 ? "top" : undefined}>
                {f ? <Link href={`/film/${f.s}/`} prefetch={false} className="press" onClick={() => track("homecard", f.s, "winner")}>{body}</Link> : <div>{body}</div>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** a small laurel, for the awards */
function Laurel() {
  return (
    <svg className="laurel" viewBox="0 0 48 48" width="40" height="40" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 40c-6-4-9-11-8-19M32 40c6-4 9-11 8-19" />
      <path d="M9 28c3 0 5 2 6 5M8 21c3 0 5 2 6 5M10 14c2 1 4 3 4 6M39 28c-3 0-5 2-6 5M40 21c-3 0-5 2-6 5M38 14c-2 1-4 3-4 6" />
      <path d="M24 13l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z" fill="currentColor" stroke="none" />
    </svg>
  );
}
