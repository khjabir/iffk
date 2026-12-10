"use client";
import { useEffect, useMemo, useState } from "react";
import { FILMS, onlyScheduled } from "@/lib/data";
import { actions, useStore } from "@/lib/store";
import { DIMS, dimValues, emptyTaste, loadTasteExtra, tasteIsSet, type Dim, type Extra, type Taste } from "@/lib/taste";
import { TopBar, Tile, toast } from "@/components/ui";
import { useMatcher } from "@/components/match";
import { I } from "@/components/icons";

// how many options to show before asking people to search
const SHOW: Record<Dim, number> = { language: 16, genre: 40, country: 18, region: 20, director: 10, actor: 10, studio: 10, circuit: 20, section: 12 };
const RUNTIMES: { label: string; v: number | null }[] = [{ label: "Any length", v: null }, { label: "Under 1h 45m", v: 105 }, { label: "Under 2h", v: 120 }, { label: "Under 2h 30m", v: 150 }];

function TriChip({ value, count, state, onTap, avoidable }: { value: string; count?: number; state: "love" | "avoid" | null; onTap: () => void; avoidable: boolean }) {
  const label = state === "love" ? `${value}: love. Tap to ${avoidable ? "avoid" : "clear"}` : state === "avoid" ? `${value}: avoid. Tap to clear` : `${value}. Tap to love`;
  return (
    <button className={`tchip press ${state ?? ""}`} onClick={onTap} aria-label={label} aria-pressed={!!state}>
      {state === "love" && "♥ "}{value}{count != null && <span className="n">{count}</span>}
    </button>
  );
}

function DimSection({ dim, taste, extra, set }: { dim: (typeof DIMS)[number]; taste: Taste; extra: Record<string, Extra> | null; set: (t: Taste) => void }) {
  const [q, setQ] = useState("");
  const all = useMemo(() => dimValues(dim.key, extra), [dim.key, extra]);
  const love = taste.love[dim.key] ?? [];
  const avoid = taste.avoid[dim.key] ?? [];
  const picked = new Set([...love, ...avoid]);
  const long = all.length > SHOW[dim.key];
  const ql = q.trim().toLowerCase();
  const list = ql
    ? all.filter((v) => v.value.toLowerCase().includes(ql)).slice(0, 24)
    : [...all.filter((v) => picked.has(v.value)), ...all.filter((v) => !picked.has(v.value)).slice(0, SHOW[dim.key])];
  const tap = (v: string) => {
    const l = love.includes(v), a = avoid.includes(v);
    const nl = l ? love.filter((x) => x !== v) : a ? love : [...love, v];
    const na = l && dim.avoidable ? [...avoid, v] : a ? avoid.filter((x) => x !== v) : avoid;
    set({ ...taste, love: { ...taste.love, [dim.key]: nl }, avoid: { ...taste.avoid, [dim.key]: na } });
  };
  if (!all.length) return null;
  return (
    <section className="tsec">
      <h2>{dim.label}</h2>
      <p>{dim.hint}{love.length || avoid.length ? `. ${love.length} loved${avoid.length ? `, ${avoid.length} avoided` : ""}.` : "."}</p>
      {long && (
        <label className="searchbox" style={{ marginBottom: 10 }}>
          <I.search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Find ${dim.label.toLowerCase()} (${all.length} in the programme)`} />
        </label>
      )}
      <div className="tchips">
        {list.map((v) => <TriChip key={v.value} value={v.value} count={v.count} avoidable={dim.avoidable} state={love.includes(v.value) ? "love" : avoid.includes(v.value) ? "avoid" : null} onTap={() => tap(v.value)} />)}
        {ql && !list.length && <span className="note">Nothing matches “{q}”.</span>}
      </div>
    </section>
  );
}

export default function TastePage() {
  const stored = useStore((s) => s.taste);
  const list = useStore((s) => s.list);
  const taste: Taste = { ...emptyTaste, ...(stored ?? {}) };
  const set = (t: Taste) => actions.setTaste(t);
  const [extra, setExtra] = useState<Record<string, Extra> | null>(null);
  useEffect(() => { loadTasteExtra().then(setExtra); }, []);
  const { score, active } = useMatcher();
  const top = useMemo(() => (active ? onlyScheduled(FILMS).map((f) => ({ f, m: score(f) })).filter((x) => x.m && !list[x.f.s]).sort((a, b) => b.m!.pct - a.m!.pct).slice(0, 12) : []), [active, score, list]);
  const warnings = useMemo(() => {
    const c = new Map<string, number>();
    for (const x of Object.values(extra ?? {})) for (const w of x.w) c.set(w, (c.get(w) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [extra]);
  const listCount = Object.keys(list).length;

  return (
    <main>
      <TopBar title="Your taste" />
      <div className="largetitle">
        <h1>Your taste</h1>
        <p>Pick what you like and what you’d rather skip. Every film then gets a match score.</p>
      </div>
      <div className="taphow ui" aria-label="How tapping works">
        <b>Tap a choice to change it</b>
        <div className="taphow-steps">
          <div><span className="tchip">Drama</span><small>Not picked</small></div>
          <i aria-hidden>›</i>
          <div><span className="tchip love">♥ Drama</span><small>1 tap: Love<br />shown higher</small></div>
          <i aria-hidden>›</i>
          <div><span className="tchip avoid">Drama</span><small>2 taps: Avoid<br />shown lower</small></div>
          <i aria-hidden>›</i>
          <div><span className="tchip">Drama</span><small>3 taps: back<br />to not picked</small></div>
        </div>
      </div>

      <div className="group">
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} role="switch" aria-checked={taste.learn !== false} onClick={() => set({ ...taste, learn: taste.learn === false })}>
          <div className="main"><b>Learn from my list</b><small>{listCount ? `Uses your ${listCount} Must see, Maybe and rated films` : "Picks and star ratings you add will sharpen matches"}</small></div>
          <span className="switch" aria-checked={taste.learn !== false} />
        </button>
      </div>

      {DIMS.filter((d) => ["language", "genre"].includes(d.key)).map((d) => <DimSection key={d.key} dim={d} taste={taste} extra={extra} set={set} />)}

      <section className="tsec">
        <h2>New or classic</h2>
        <p>Premieres versus restorations and retrospectives.</p>
        <div className="seg ui">
          {(["new", "both", "classic"] as const).map((v) => <button key={v} aria-pressed={(taste.era ?? "both") === v} onClick={() => set({ ...taste, era: v })}>{v === "new" ? "New films" : v === "both" ? "Both" : "Classics"}</button>)}
        </div>
      </section>

      {DIMS.filter((d) => !["language", "genre"].includes(d.key)).map((d) => <DimSection key={d.key} dim={d} taste={taste} extra={extra} set={set} />)}

      <section className="tsec">
        <h2>Running time</h2>
        <p>Longer films lose points, more the longer they run.</p>
        <div className="tchips">
          {RUNTIMES.map((r) => <button key={r.label} className={`tchip press ${(taste.maxRuntime ?? null) === r.v ? "love" : ""}`} onClick={() => set({ ...taste, maxRuntime: r.v })}>{r.label}</button>)}
        </div>
      </section>

      <section className="tsec">
        <h2>Audience ratings</h2>
        <p>How much IMDb, Letterboxd and MUBI scores should count.</p>
        <div className="seg ui">
          {([0, 1, 2] as const).map((v) => <button key={v} aria-pressed={(taste.ratings ?? 1) === v} onClick={() => set({ ...taste, ratings: v })}>{v === 0 ? "Not at all" : v === 1 ? "Somewhat" : "A lot"}</button>)}
        </div>
      </section>

      {warnings.length > 0 && (
        <section className="tsec">
          <h2>Content to avoid</h2>
          <p>Films with these warnings drop sharply. Warnings come from MUBI and cover {Object.values(extra ?? {}).filter((x) => x.w.length).length} films.</p>
          <div className="tchips">
            {warnings.map(([w, n]) => {
              const on = taste.warnings?.includes(w);
              return <button key={w} className={`tchip press ${on ? "avoid" : ""}`} onClick={() => set({ ...taste, warnings: on ? taste.warnings!.filter((x) => x !== w) : [...(taste.warnings ?? []), w] })}>{w}<span className="n">{n}</span></button>;
            })}
          </div>
        </section>
      )}

      {top.length > 0 && (
        <section className="shelf">
          <div className="shelf-head"><h2>Best matches right now</h2></div>
          <p className="shelf-sub">Films not on your list yet. Updates as you change your taste.</p>
          <div className="rail">{top.map(({ f, m }) => <Tile key={f.s} f={f} sub={`${m!.pct}% match`} />)}</div>
        </section>
      )}

      {tasteIsSet(taste) && (
        <div style={{ padding: "26px var(--pad) 0" }}>
          <button className="btn quiet press" onClick={() => { set({ ...emptyTaste, learn: taste.learn }); toast("Taste cleared"); }}>Clear my taste</button>
        </div>
      )}
    </main>
  );
}
