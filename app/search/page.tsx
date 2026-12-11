"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { search, facetCounts, filmsHref, loadSearchExtra } from "@/lib/data";
import { Row } from "@/components/ui";
import { I } from "@/components/icons";
import { actions, useStore } from "@/lib/store";
import { track } from "@/lib/track";

const SUGGEST = [
  ...facetCounts("director").filter((d) => d.count >= 3).map((d) => ({ label: d.value, href: filmsHref({ director: [d.value] }) })),
  ...facetCounts("language").slice(0, 6).map((d) => ({ label: d.value, href: filmsHref({ language: [d.value] }) })),
  { label: "Cannes", href: filmsHref({ circuit: ["Cannes"] }) },
  { label: "Berlin", href: filmsHref({ circuit: ["Berlin"] }) },
  { label: "Venice", href: filmsHref({ circuit: ["Venice"] }) },
  { label: "Animation", href: filmsHref({ genre: ["Animation"] }) },
  { label: "Horror", href: filmsHref({ genre: ["Horror"] }) },
];

export default function SearchPage() {
  const [q, setQ] = useState("");
  const recent = useStore((s) => s.recent);
  const input = useRef<HTMLInputElement>(null);
  const [extraTick, setExtraTick] = useState(0);
  const results = useMemo(() => search(q), [q, extraTick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { input.current?.focus({ preventScroll: true }); loadSearchExtra()?.then(() => setExtraTick((n) => n + 1)); }, []);
  useEffect(() => {
    if (q.trim().length < 3) return;
    const t = setTimeout(() => { actions.pushRecent(q); track("search", null, q.trim(), results.length); }, 1500);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <main>
      <div className="largetitle" style={{ paddingTop: "calc(var(--safe-top) + 26px)" }}>
        <h1>Search</h1>
      </div>
      <div style={{ position: "sticky", top: 0, zIndex: 10, padding: "calc(var(--safe-top) + 8px) 0 10px", background: "var(--backwater)" }}>
        <label className="searchbox">
          <I.search />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, director, actor, plot…" enterKeyHint="search" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
          {q && <button aria-label="Clear search" onClick={() => setQ("")} style={{ width: 20, height: 20, color: "var(--kasavu-dim)" }}><I.x /></button>}
        </label>
      </div>

      {q.trim() ? (
        <>
          <p className="note" style={{ padding: "0 var(--pad)" }}>{results.length ? `${results.length} ${results.length === 1 ? "film" : "films"}` : ""}</p>
          <div className="rows">{results.map((f) => <Row key={f.s} f={f} quick />)}</div>
          {!results.length && (
            <div className="empty">
              <h2>Nothing for “{q}”</h2>
              <p>Try the original title, a director’s surname, or a country.</p>
            </div>
          )}
        </>
      ) : (
        <>
          {recent.length > 0 && (
            <section className="shelf" style={{ marginTop: 12 }}>
              <div className="shelf-head"><h2>Recent</h2><button className="linkbtn press" onClick={() => actions.clearRecent()}>Clear</button></div>
              <div className="chips" style={{ flexWrap: "wrap" }}>
                {recent.map((r) => <button key={r} className="chip press" onClick={() => setQ(r)}>{r}</button>)}
              </div>
            </section>
          )}
          <section className="shelf" style={{ marginTop: 18 }}>
            <div className="shelf-head"><h2>Try</h2></div>
            <div className="chips" style={{ flexWrap: "wrap" }}>
              {SUGGEST.map((s) => <Link key={s.label} href={s.href} className="chip press" prefetch={false}>{s.label}</Link>)}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
