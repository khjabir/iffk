"use client";
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FILMS, FACETS, FACET, applyFilters, facetCounts, sortFilms, SORTS, filmsHref, type FacetKey, type Filters, type SortKey } from "@/lib/data";
import { Row, Sheet, TopBar } from "@/components/ui";
import { I } from "@/components/icons";
import { FacetLogo } from "@/components/facetlogo";
import { useMatcher } from "@/components/match";
import { useStore } from "@/lib/store";
import { track } from "@/lib/track";

function readFilters(sp: URLSearchParams): Filters {
  const f: Filters = {};
  for (const d of FACETS) {
    const v = sp.getAll(d.key);
    if (v.length) f[d.key] = v;
  }
  return f;
}

function titleFor(f: Filters) {
  const parts = Object.entries(f).flatMap(([, v]) => v ?? []);
  if (!parts.length) return "All films";
  if (parts.length === 1) return parts[0];
  return parts.slice(0, 2).join(" + ") + (parts.length > 2 ? ` + ${parts.length - 2}` : "");
}

function FilmsInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const filters = useMemo(() => readFilters(new URLSearchParams(sp.toString())), [sp]);
  const sort = (sp.get("sort") as SortKey) || "programme";
  const { score, active: matching } = useMatcher();
  const list = useStore((s) => s.list);
  const skipped = useMemo(() => new Set(Object.entries(list).filter(([, e]) => e.pick === "skip").map(([k]) => k)), [list]);
  const [hideSkipped, setHideSkipped] = useState(false);
  const films = useMemo(() => {
    let base = applyFilters(FILMS, filters);
    if (hideSkipped) base = base.filter((f) => !skipped.has(f.s));
    if (sort === "match" && matching) return base.map((f) => ({ f, p: skipped.has(f.s) ? -1 : score(f)?.pct ?? 0 })).sort((a, b) => b.p - a.p).map((x) => x.f);
    return sortFilms(base, sort);
  }, [filters, sort, matching, score, hideSkipped, skipped]);
  const skippedHere = useMemo(() => applyFilters(FILMS, filters).filter((f) => skipped.has(f.s)).length, [filters, skipped]);
  const [sheet, setSheet] = useState<null | "filter" | "sort">(null);
  const [openFacet, setOpenFacet] = useState<FacetKey | null>(null);
  const active = Object.entries(filters).flatMap(([k, v]) => (v ?? []).map((x) => ({ k: k as FacetKey, v: x })));

  const go = (f: Filters, s: SortKey = sort) => router.replace(filmsHref(f, s), { scroll: false });
  const toggle = (k: FacetKey, v: string) => {
    const cur = filters[k] ?? [];
    if (!cur.includes(v)) track("filter", null, `${k}:${v}`);
    go({ ...filters, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] });
  };
  const title = titleFor(filters);

  return (
    <main>
      <TopBar title={title} />
      <div className="largetitle">
        <h1>{title}</h1>
        <p>{films.length} {films.length === 1 ? "film" : "films"}{sort !== "programme" ? `, ${SORTS.find((s) => s.key === sort)?.label.toLowerCase()}` : ""}</p>
      </div>
      <div className="toolbar ui">
        <button className="chip press" onClick={() => setSheet("filter")}><I.filter /> Filter{active.length ? ` (${active.length})` : ""}</button>
        <button className="chip press" onClick={() => setSheet("sort")}><I.sort /> Sort</button>
        {skippedHere > 0 && <button className={`chip press ${hideSkipped ? "on" : ""}`} aria-pressed={hideSkipped} onClick={() => setHideSkipped(!hideSkipped)}>{hideSkipped ? `Show ${skippedHere} hidden` : "Hide not interested"}</button>}
      </div>
      {active.length > 0 && (
        <div className="chips ui" style={{ paddingBottom: 6 }}>
          {active.map(({ k, v }) => (
            <button key={k + v} className="chip on press" onClick={() => toggle(k, v)} aria-label={`Remove ${v}`}>{v} <span className="n">✕</span></button>
          ))}
          {active.length > 1 && <button className="linkbtn press" style={{ flex: "none", padding: "0 6px" }} onClick={() => go({})}>Clear all</button>}
        </div>
      )}
      <div className="rows">
        {films.map((f) => <Row key={f.s} f={f} />)}
      </div>
      {!films.length && (
        <div className="empty">
          <h2>No films match</h2>
          <p>Remove a filter to see more of the programme.</p>
          <button className="btn quiet press" onClick={() => go({})}>Clear all filters</button>
        </div>
      )}

      <Sheet open={sheet === "sort"} onClose={() => setSheet(null)} title="Sort by">
        <div className="group" style={{ marginTop: 0 }}>
          {SORTS.filter((s) => s.key !== "match" || matching).map((s) => (
            <button key={s.key} className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={() => { go(filters, s.key); setSheet(null); track("sort", null, s.key); }}>
              <div className="main"><b>{s.label}</b></div>
              {sort === s.key && <span style={{ color: "var(--ochre)" }}>✓</span>}
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={sheet === "filter"} onClose={() => { setSheet(null); setOpenFacet(null); }} title={openFacet ? FACET[openFacet].label : "Filter"}
        right={openFacet ? <button className="linkbtn press" onClick={() => setOpenFacet(null)}>All filters</button> : <button className="linkbtn press" onClick={() => setSheet(null)}>Show {films.length}</button>}>
        {!openFacet ? (
          <div className="group" style={{ marginTop: 0 }}>
            {FACETS.map((d) => {
              const sel = filters[d.key] ?? [];
              return (
                <button key={d.key} className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={() => setOpenFacet(d.key)}>
                  <div className="main"><b>{d.label}</b><small>{sel.length ? sel.join(", ") : "Any"}</small></div>
                  <I.chev />
                </button>
              );
            })}
          </div>
        ) : (
          <FacetPicker facet={openFacet} filters={filters} onToggle={toggle} />
        )}
      </Sheet>
    </main>
  );
}

function FacetPicker({ facet, filters, onToggle }: { facet: FacetKey; filters: Filters; onToggle: (k: FacetKey, v: string) => void }) {
  // counts reflect the other active filters, so you never pick a dead end
  const others = { ...filters, [facet]: [] };
  const base = applyFilters(FILMS, others);
  const counts = facetCounts(facet, base);
  const all = facetCounts(facet);
  const sel = filters[facet] ?? [];
  const [q, setQ] = useState("");
  const merged = all.map((v) => ({ value: v.value, count: counts.find((c) => c.value === v.value)?.count ?? 0 }))
    .filter((v) => !q || v.value.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      {all.length > 14 && (
        <label className="searchbox" style={{ marginBottom: 10 }}>
          <I.search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find" />
        </label>
      )}
      <div className="group" style={{ marginTop: 0 }}>
        {merged.map((v) => {
          const on = sel.includes(v.value);
          return (
            <button key={v.value} className="cell press" style={{ width: "100%", textAlign: "left", opacity: v.count || on ? 1 : 0.4 }} onClick={() => onToggle(facet, v.value)} aria-pressed={on}>
              <div className="main"><b className="withlogo"><FacetLogo facet={facet} value={v.value} />{v.value}</b></div>
              <span className="count">{v.count}</span>
              <span style={{ width: 22, height: 22, borderRadius: 6, border: on ? "0" : "1.5px solid var(--kasavu-faint)", background: on ? "var(--ochre)" : "transparent", color: "var(--ochre-ink)", display: "grid", placeItems: "center", fontWeight: 700, fontSize: 14 }}>{on ? "✓" : ""}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

export default function FilmsPage() {
  return (
    <Suspense fallback={
      <main aria-busy="true">
        <TopBar title="Films" />
        <div className="largetitle"><div className="skel" style={{ height: 36, width: "60%" }} /><div className="skel" style={{ height: 16, width: "30%", marginTop: 12 }} /></div>
        <div className="rows">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="row"><div className="skel" style={{ width: 64, aspectRatio: "2 / 3" }} /><div><div className="skel" style={{ height: 18, width: "70%" }} /><div className="skel" style={{ height: 13, width: "50%", marginTop: 10 }} /><div className="skel" style={{ height: 13, width: "40%", marginTop: 8 }} /></div></div>
          ))}
        </div>
      </main>
    }>
      <FilmsInner />
    </Suspense>
  );
}
