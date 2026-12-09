"use client";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";

/*
 * Small SVG charts for the insights page. One axis per chart, thin marks, recessive grid,
 * hover tooltips on every mark, legends whenever there's more than one series.
 * Colours are validated for the dark teal panel (#173c3e): --s1 ochre, --s2 blue, --neg red; text always uses text colours.
 */

export const fmt = (n: number | null | undefined, d = 0) => (n == null || Number.isNaN(n) ? "–" : n.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d }));
export const pct = (n: number | null | undefined, d = 0) => (n == null || !Number.isFinite(n) ? "–" : `${(n * 100).toFixed(d)}%`);
const niceMax = (m: number) => {
  if (m <= 4) return Math.max(1, Math.ceil(m));
  const p = 10 ** Math.floor(Math.log10(m));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= m) ?? m;
};

/* ---------- tooltip that follows the pointer inside a chart ---------- */
function Tip({ x, children }: { x: number; children: ReactNode }) {
  return <div className="vtip" style={{ left: `${Math.min(88, Math.max(12, x * 100))}%` }}>{children}</div>;
}

export function Legend({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <div className="vlegend">
      {items.map((i) => <span key={i.label}><i style={{ background: i.color }} />{i.label}{i.value && <b>{i.value}</b>}</span>)}
    </div>
  );
}

/* ---------- sparkline for headline tiles ---------- */
export function Sparkline({ values, color = "var(--s1)" }: { values: number[]; color?: string }) {
  if (values.length < 2 || values.every((v) => !v)) return <svg className="spark" viewBox="0 0 100 28" aria-hidden />;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 96 + 2, 26 - (v / max) * 22]);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox="0 0 100 28" aria-hidden preserveAspectRatio="none">
      <path d={`${d} L98,28 L2,28 Z`} fill={color} opacity={0.12} />
      <path d={d} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Change against the previous period of the same length. */
export function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (!prev && !cur) return <span className="delta flat">no activity yet</span>;
  if (!prev) return <span className="delta up">new this period</span>;
  const ch = (cur - prev) / prev;
  const cls = Math.abs(ch) < 0.02 ? "flat" : ch > 0 ? "up" : "down";
  return <span className={`delta ${cls}`}><i aria-hidden>{cls === "up" ? "▲" : cls === "down" ? "▼" : "■"}</i>{cls === "up" ? "Up" : cls === "down" ? "Down" : "About level"} {cls === "flat" ? "" : pct(Math.abs(ch))} <em>vs previous period</em></span>;
}

export function Kpi({ label, value, cur, prev, series, sub }: { label: string; value: string; cur?: number; prev?: number; series?: number[]; sub?: string }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <b className="kpi-value">{value}</b>
      {cur != null && prev != null && <Delta cur={cur} prev={prev} />}
      {sub && <small>{sub}</small>}
      {series && <Sparkline values={series} />}
    </div>
  );
}

/* ---------- line chart with crosshair ---------- */
export function LineChart({ labels, series, height = 200, yFmt = (v: number) => fmt(v), tipLabel }: {
  labels: string[]; series: { name: string; color: string; values: number[] }[]; height?: number; yFmt?: (v: number) => string; tipLabel?: (i: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const n = labels.length;
  if (!n || series.every((s) => s.values.every((v) => !v))) return <p className="note empty-chart">No data for this period yet.</p>;
  const W = 640, H = height, G = 44, B = 24, T = 10;
  const max = niceMax(Math.max(...series.flatMap((s) => s.values), 1));
  const x = (i: number) => G + (n === 1 ? (W - G) / 2 : (i / (n - 1)) * (W - G - 8));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, max / 2, max];
  const step = Math.max(1, Math.ceil(n / 7));
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - G) / (W - G - 8)) * (n - 1)))));
  };
  return (
    <figure className="vchart">
      {series.length > 1 && <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />}
      <div className="vwrap">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => s.name).join(", ")} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => <g key={t}><line x1={G} x2={W} y1={y(t)} y2={y(t)} className="vgrid" /><text x={G - 8} y={y(t) + 4} className="vtick" textAnchor="end">{yFmt(t)}</text></g>)}
          {labels.map((l, i) => (i % step === 0 || i === n - 1) && <text key={l + i} x={x(i)} y={H - 6} className="vtick" textAnchor="middle">{l}</text>)}
          {series.map((s) => {
            const d = s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
            return (
              <g key={s.name}>
                {series.length === 1 && <path d={`${d} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={s.color} opacity={0.1} />}
                <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              </g>
            );
          })}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="vcross" />
              {series.map((s) => <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r={4.5} fill={s.color} stroke="var(--deep)" strokeWidth={2} />)}
            </g>
          )}
        </svg>
        {hover != null && (
          <Tip x={x(hover) / W}>
            <b>{tipLabel ? tipLabel(hover) : labels[hover]}</b>
            {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}: {yFmt(s.values[hover])}</span>)}
          </Tip>
        )}
      </div>
    </figure>
  );
}

/* ---------- stacked columns (2px gaps between segments) ---------- */
export function StackedColumns({ labels, series, height = 200, tipLabel }: {
  labels: string[]; series: { name: string; color: string; values: number[] }[]; height?: number; tipLabel?: (i: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const totals = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  if (!n || totals.every((t) => !t)) return <p className="note empty-chart">No data for this period yet.</p>;
  const W = 640, H = height, G = 44, B = 24, T = 10;
  const max = niceMax(Math.max(...totals, 1));
  const bw = (W - G) / n, w = Math.max(2, Math.min(26, bw - 3));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const step = Math.max(1, Math.ceil(n / 7));
  return (
    <figure className="vchart">
      <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />
      <div className="vwrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => s.name).join(" and ")} onPointerLeave={() => setHover(null)}>
          {[0, max / 2, max].map((t) => <g key={t}><line x1={G} x2={W} y1={y(t)} y2={y(t)} className="vgrid" /><text x={G - 8} y={y(t) + 4} className="vtick" textAnchor="end">{fmt(t)}</text></g>)}
          {labels.map((l, i) => {
            const cx = G + i * bw + bw / 2;
            let base = 0;
            const segs = series.map((s, si) => {
              const v = s.values[i] ?? 0;
              const y0 = y(base), y1 = y(base + v);
              base += v;
              if (!v) return null;
              const top = si === series.length - 1 || series.slice(si + 1).every((o) => !(o.values[i] ?? 0));
              const h = Math.max(1, y0 - y1 - (si ? 2 : 0)); // 2px surface gap between segments
              const r = top ? Math.min(4, w / 2, h) : 0;
              const x0 = cx - w / 2, yt = y0 - (si ? 2 : 0) - h;
              return <path key={s.name} fill={s.color} opacity={hover == null || hover === i ? 1 : 0.55}
                d={`M${x0},${yt + h} V${yt + r} Q${x0},${yt} ${x0 + r},${yt} H${x0 + w - r} Q${x0 + w},${yt} ${x0 + w},${yt + r} V${yt + h} Z`} />;
            });
            return (
              <g key={l + i} onPointerEnter={() => setHover(i)}>
                <rect x={G + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
                {segs}
                {(i % step === 0 || i === n - 1) && <text x={cx} y={H - 6} className="vtick" textAnchor="middle">{l}</text>}
              </g>
            );
          })}
        </svg>
        {hover != null && (
          <Tip x={(G + hover * bw + bw / 2) / W}>
            <b>{tipLabel ? tipLabel(hover) : labels[hover]}</b>
            {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}: {fmt(s.values[hover])}</span>)}
            <span>Total: {fmt(totals[hover])}</span>
          </Tip>
        )}
      </div>
    </figure>
  );
}

/* ---------- simple single-series columns ---------- */
export function Columns({ labels, values, height = 160, name, tipLabel, color = "var(--s1)", every }: {
  labels: string[]; values: number[]; height?: number; name: string; tipLabel?: (i: number) => string; color?: string; every?: number;
}) {
  return <StackedColumnsSingle labels={labels} values={values} height={height} name={name} tipLabel={tipLabel} color={color} every={every} />;
}
function StackedColumnsSingle({ labels, values, height, name, tipLabel, color, every }: { labels: string[]; values: number[]; height: number; name: string; tipLabel?: (i: number) => string; color: string; every?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  if (!n || values.every((v) => !v)) return <p className="note empty-chart">No data for this period yet.</p>;
  const W = 640, H = height, G = 44, B = 24, T = 10;
  const max = niceMax(Math.max(...values, 1));
  const bw = (W - G) / n, w = Math.max(2, Math.min(n <= 8 ? 56 : 26, bw - 3));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const step = every ?? Math.max(1, Math.ceil(n / 8));
  return (
    <figure className="vchart">
      <div className="vwrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={name} onPointerLeave={() => setHover(null)}>
          {[0, max / 2, max].map((t) => <g key={t}><line x1={G} x2={W} y1={y(t)} y2={y(t)} className="vgrid" /><text x={G - 8} y={y(t) + 4} className="vtick" textAnchor="end">{fmt(t)}</text></g>)}
          {values.map((v, i) => {
            const cx = G + i * bw + bw / 2, h = v ? Math.max(2, y(0) - y(v)) : 0, r = Math.min(4, w / 2, h), x0 = cx - w / 2, yt = y(0) - h;
            return (
              <g key={i} onPointerEnter={() => setHover(i)}>
                <rect x={G + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
                {v > 0 && <path fill={color} opacity={hover == null || hover === i ? 1 : 0.55} d={`M${x0},${y(0)} V${yt + r} Q${x0},${yt} ${x0 + r},${yt} H${x0 + w - r} Q${x0 + w},${yt} ${x0 + w},${yt + r} V${y(0)} Z`} />}
                {(i % step === 0) && <text x={cx} y={H - 6} className="vtick" textAnchor="middle">{labels[i]}</text>}
              </g>
            );
          })}
        </svg>
        {hover != null && <Tip x={(G + hover * bw + bw / 2) / W}><b>{tipLabel ? tipLabel(hover) : labels[hover]}</b><span>{name}: {fmt(values[hover])}</span></Tip>}
      </div>
    </figure>
  );
}

/* ---------- weekday × hour heatmap (one hue, light → strong) ---------- */
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function Heatmap({ cells }: { cells: { dow: number; h: number; n: number }[] }) {
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null);
  const grid = DAYS.map((_, d) => Array.from({ length: 24 }, (_, h) => cells.find((c) => c.dow === d + 1 && c.h === h)?.n ?? 0));
  const nz = grid.flat().filter((v) => v > 0).sort((a, b) => a - b);
  if (!nz.length) return <p className="note empty-chart">No data for this period yet.</p>;
  // scale to the 95th percentile so one unusually busy hour doesn't wash out the rest
  const max = Math.max(1, nz[Math.min(nz.length - 1, Math.floor(nz.length * 0.95))]);
  const shade = (v: number) => (v ? `rgba(208,144,31,${(0.14 + 0.86 * Math.min(1, v / max)).toFixed(3)})` : "rgba(239,230,207,.05)");
  const hours = Array.from({ length: 24 }, (_, h) => grid.reduce((a, row) => a + row[h], 0));
  return (
    <figure className="vchart">
      <div className="heat" onPointerLeave={() => setHover(null)}>
        <span />
        {Array.from({ length: 24 }, (_, h) => <span key={h} className="heat-h">{h % 3 === 0 ? h : ""}</span>)}
        {grid.map((row, d) => [
          <span key={`l${d}`} className="heat-d">{DAYS[d]}</span>,
          ...row.map((v, h) => <i key={`${d}-${h}`} style={{ background: shade(v) }} onPointerEnter={() => setHover({ d, h })}
            className={hover && hover.d === d && hover.h === h ? "on" : undefined} aria-label={`${DAYS[d]} ${h}:00, ${v} views`} />),
        ])}
      </div>
      <div className="heat-foot">
        <span className="heat-scale">Fewer<i style={{ background: shade(max * 0.05) }} /><i style={{ background: shade(max * 0.3) }} /><i style={{ background: shade(max * 0.65) }} /><i style={{ background: shade(max) }} />More</span>
        <span>{hover ? <><b>{DAYS[hover.d]} {hover.h}:00–{hover.h + 1}:00</b>: {fmt(grid[hover.d][hover.h])} film views</> : "Hover a cell for the count. India time."}</span>
      </div>
      <div style={{ marginTop: 14 }}>
        <Columns labels={hours.map((_, h) => `${h}h`)} values={hours} name="Film views" height={130} every={3} tipLabel={(h) => `${h}:00–${h + 1}:00, all days`} />
      </div>
    </figure>
  );
}

/* ---------- funnel ---------- */
export function Funnel({ steps }: { steps: { label: string; n: number; hint?: string }[] }) {
  const top = Math.max(1, steps[0]?.n ?? 1);
  if (!steps[0]?.n) return <p className="note empty-chart">No data for this period yet.</p>;
  return (
    <ol className="funnel">
      {steps.map((s, i) => (
        <li key={s.label} title={s.hint}>
          <div className="funnel-top"><span>{s.label}</span><b>{fmt(s.n)}</b></div>
          <div className="funnel-bar"><i style={{ width: `${Math.max(1, (s.n / top) * 100)}%` }} /></div>
          <small>{i === 0 ? "people this period" : `${pct(s.n / top)} of everyone${steps[i - 1].n ? `, ${pct(s.n / steps[i - 1].n)} of the step before` : ""}`}</small>
        </li>
      ))}
    </ol>
  );
}

/* ---------- scatter with a diagonal reference ---------- */
export function Scatter({ points, xLabel, yLabel, min = 0, max = 10 }: {
  points: { id: string; label: string; x: number; y: number; n?: number; href?: string }[]; xLabel: string; yLabel: string; min?: number; max?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!points.length) return <p className="note empty-chart">Appears once films have 2 or more app ratings.</p>;
  const W = 640, H = 400, G = 44, B = 36, T = 10, R = 12;
  const sx = (v: number) => G + ((v - min) / (max - min)) * (W - G - R);
  const sy = (v: number) => T + (H - T - B) * (1 - (v - min) / (max - min));
  const ticks = Array.from({ length: 6 }, (_, i) => min + ((max - min) / 5) * i);
  const p = hover != null ? points[hover] : null;
  return (
    <figure className="vchart">
      <div className="vwrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${yLabel} against ${xLabel}`} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => <g key={t}><line x1={G} x2={W - R} y1={sy(t)} y2={sy(t)} className="vgrid" /><text x={G - 8} y={sy(t) + 4} className="vtick" textAnchor="end">{fmt(t)}</text>
            <text x={sx(t)} y={H - B + 16} className="vtick" textAnchor="middle">{fmt(t)}</text></g>)}
          <line x1={sx(min)} y1={sy(min)} x2={sx(max)} y2={sy(max)} className="vref" />
          <text x={sx(min + (max - min) * 0.18) + 6} y={sy(min + (max - min) * 0.18) - 6} className="vtick" textAnchor="start">same score</text>
          <text x={(G + W - R) / 2} y={H - 4} className="vaxis" textAnchor="middle">{xLabel}</text>
          <text x={12} y={(T + H - B) / 2} className="vaxis" textAnchor="middle" transform={`rotate(-90 12 ${(T + H - B) / 2})`}>{yLabel}</text>
          {points.map((pt, i) => (
            <g key={pt.id} onPointerEnter={() => setHover(i)}>
              <circle cx={sx(pt.x)} cy={sy(pt.y)} r={14} fill="transparent" />
              <circle cx={sx(pt.x)} cy={sy(pt.y)} r={hover === i ? 7 : 5} fill={pt.y >= pt.x ? "var(--s2)" : "var(--neg)"} stroke="var(--deep)" strokeWidth={2} />
            </g>
          ))}
        </svg>
        {p && <Tip x={sx(p.x) / W}><b>{p.label}</b><span>{yLabel}: {fmt(p.y, 1)}</span><span>{xLabel}: {fmt(p.x, 1)}</span>{p.n != null && <span>{p.n} app ratings</span>}</Tip>}
      </div>
      <Legend items={[{ label: "Audience likes it more", color: "var(--s2)" }, { label: "Audience likes it less", color: "var(--neg)" }]} />
    </figure>
  );
}

/* ---------- diverging bars (e.g. love vs avoid) ---------- */
export function Diverging({ rows, left, right }: { rows: { label: string; l: number; r: number }[]; left: string; right: string }) {
  const [hover, setHover] = useState<string | null>(null);
  if (!rows.length) return <p className="note empty-chart">Nothing yet.</p>;
  const max = Math.max(1, ...rows.flatMap((r) => [r.l, r.r]));
  return (
    <div className="div-bars">
      <Legend items={[{ label: left, color: "var(--neg)" }, { label: right, color: "var(--s2)" }]} />
      {rows.map((r) => (
        <div key={r.label} className={`div-row ${hover === r.label ? "on" : ""}`} onPointerEnter={() => setHover(r.label)} onPointerLeave={() => setHover(null)}>
          <span className="div-l">{r.l ? fmt(r.l) : ""}<i style={{ width: `${(r.l / max) * 100}%` }} /></span>
          <span className="div-name">{r.label}</span>
          <span className="div-r"><i style={{ width: `${(r.r / max) * 100}%` }} />{r.r ? fmt(r.r) : ""}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- ranked bar list ---------- */
export function BarList({ rows, value, max, color }: { rows: { label: string; v: number; href?: string; extra?: string; color?: string }[]; value?: (v: number) => string; max?: number; color?: string }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r.v));
  if (!rows.length) return <p className="note empty-chart">Nothing yet.</p>;
  return (
    <ul className="barlist">
      {rows.map((r, i) => (
        <li key={r.label + i}>
          <div className="bl-top">{r.href ? <Link href={r.href} target="_blank">{r.label}</Link> : <span>{r.label}</span>}<b>{value ? value(r.v) : fmt(r.v)}</b></div>
          <div className="bl-bar"><i style={{ width: `${Math.max(0.5, (r.v / m) * 100)}%`, background: r.color ?? color }} /></div>
          {r.extra && <small>{r.extra}</small>}
        </li>
      ))}
    </ul>
  );
}

/* ---------- three-tone share bar (positive / mixed / negative) ---------- */
export function ToneBar({ positive, mixed, negative }: { positive: number; mixed: number; negative: number }) {
  const parts = [["positive", positive], ["mixed", mixed], ["negative", negative]].filter(([, v]) => (v as number) > 0) as [string, number][];
  return <div className="tonebar2" title={`${positive} positive, ${mixed} mixed, ${negative} negative`}>{parts.map(([k, v]) => <i key={k} className={k} style={{ flex: v }} />)}</div>;
}

/** Renders the first `n` items, with a button to reveal the rest. */
export function Limited({ total, n, children }: { total: number; n: number; children: (limit: number) => ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      {children(all ? total : n)}
      {total > n && <button className="linkbtn more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${total}`}</button>}
    </>
  );
}
