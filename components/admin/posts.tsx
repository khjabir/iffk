"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { FILMS } from "@/lib/data";
import { useAudienceTop } from "@/lib/audience";
import { usePulse } from "@/lib/pulse";
import { useGems } from "@/components/gems";
import { BY_ID, SCREENINGS, dayLabel, festDay, isAfterMidnight, timeLabel, todayFestDay } from "@/lib/schedule";
import SCHEDULE from "@/data/schedule.json";
import type { ScheduleChange } from "@/lib/types";
import type { IndexFilm } from "@/lib/types";

/**
 * Social media posts, drawn in the browser from the live numbers and downloaded straight away as PNG.
 * Nothing is uploaded or stored. One calm house style: backwater green, kasavu cream, a thin gold double border.
 */

type Row = { f: IndexFilm; line: string; tag?: string };
type Spec = { title: string; sub: string; rows?: Row[]; numbers?: { n: string; label: string }[]; more?: string; unranked?: boolean };
type Format = "square" | "story";
const SIZE: Record<Format, [number, number]> = { square: [1080, 1080], story: [1080, 1920] };

const C = { bg: "#0f2b2d", deep: "#173c3e", cream: "#efe6cf", dim: "rgba(239,230,207,0.68)", faint: "rgba(239,230,207,0.42)", gold: "#e2a43a" };
const SERIF = '"Young Serif", Georgia, serif';
const SANS = '"Familjen Grotesk Variable", "Familjen Grotesk", system-ui, sans-serif';

const fmt = (n: number) => n.toLocaleString("en-IN");
const shortlisted = (n: number) => `${fmt(n)} delegate${n === 1 ? "" : "s"} shortlisted it`;
const meta = (f: IndexFilm) => [f.d[0], f.c[0], f.y].filter(Boolean).join("  ·  ");
const stamp = () => new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).replace("am", "AM").replace("pm", "PM");

type Stats = { overview: Record<string, number | null>; polarizing: { slug: string; title: string; n: number; avg: number; loved: number; disliked: number }[] } | null;

const TEMPLATES = [
  { key: "changes", label: "New screenings & changes" },
  { key: "top", label: "Top rated by delegates" },
  { key: "shortlisted", label: "Most shortlisted" },
  { key: "trending", label: "Trending today" },
  { key: "tomorrow", label: "Most anticipated" },
  { key: "last", label: "Last chance" },
  { key: "late", label: "Late-night shows" },
  { key: "malayalam", label: "Top Malayalam films" },
  { key: "gems", label: "Hidden gems" },
  { key: "divisive", label: "Most divisive" },
  { key: "numbers", label: "Festival in numbers" },
] as const;
type Key = (typeof TEMPLATES)[number]["key"];
const DAY_TEMPLATES: Key[] = ["changes", "tomorrow", "last", "late"];

const DAYS = [...new Set(SCREENINGS.map((s) => festDay(s.start)))].sort();
const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
/** "9:00 AM" or, for a show after midnight, "1:00 AM (17 Dec)" so the night it belongs to stays clear */
const when = (iso: string) => timeLabel(iso) + (isAfterMidnight(iso) ? ` (${new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })})` : "");
const CHANGES = ((SCHEDULE as { changes?: ScheduleChange[] }).changes ?? []);
/** The screening that took a cancelled one's place: same venue and time, the film named in the notice */
const replacement = (c: ScheduleChange) => SCREENINGS.find((s) => s.slug === c.instead && s.venue === c.was.venue && s.start === c.was.start);
/** The day an announced change lands on: where the screening is now, or where the cancelled one was */
const changeDay = (c: ScheduleChange) => festDay(c.cancelled ? (replacement(c)?.start ?? c.was.start) : BY_ID[c.id]?.start ?? c.was.start);

export function PostsTab({ stats }: { stats: Stats }) {
  const top = useAudienceTop();
  const pulse = usePulse();
  const gems = useGems();
  const [key, setKey] = useState<Key>("top");
  const [format, setFormat] = useState<Format>("square");
  const [style, setStyle] = useState<StyleKey>("classic");
  const [count, setCount] = useState(5);
  const [dayPick, setDayPick] = useState<string | null>(null); // null = the template's own day
  const [title, setTitle] = useState<string | null>(null); // null = the template's own title
  const [sub, setSub] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  const BY = useMemo(() => new Map(FILMS.map((f) => [f.s, f])), []);
  const today = todayFestDay() ?? istToday();
  const changeDays = useMemo(() => [...new Set(CHANGES.map(changeDay))].sort(), []);
  const dayFor = (k: Key) => {
    if (k === "changes") {
      // the day of the most recent announcement, while it is still to come
      const latest = [...CHANGES].sort((a, b) => b.at.localeCompare(a.at)).map(changeDay).find((d) => d >= today);
      return latest ?? changeDays.find((d) => d >= today) ?? changeDays[changeDays.length - 1];
    }
    if (k === "tomorrow") return DAYS.find((d) => d > today) ?? DAYS[DAYS.length - 1];
    return DAYS.find((d) => d >= today) ?? DAYS[DAYS.length - 1];
  };
  const day = dayPick ?? dayFor(key);
  const spec: Spec | null = useMemo(() => {
    const p = pulse?.films ?? [];
    switch (key) {
      case "top":
        return top?.films.length ? { title: "Top rated by delegates", sub: "The films festival-goers rate highest in the IFFK Planner app",
          rows: top.films.slice(0, count).map((t) => ({ f: t.f, line: `★ ${t.avg.toFixed(1)}/5  from ${t.n} ratings` })) } : null;
      case "shortlisted":
        return p.length ? { title: "Most shortlisted films", sub: "The films most delegates have on their Must see and Maybe lists",
          rows: [...p].sort((a, b) => b.shortlisted - a.shortlisted).slice(0, count).map((x) => ({ f: x.f, line: shortlisted(x.shortlisted) })) } : null;
      case "trending": {
        const t = [...p].filter((x) => x.today > 0).sort((a, b) => b.today - a.today || b.shortlisted - a.shortlisted).slice(0, count);
        return t.length ? { title: "Trending today", sub: "The films delegates added to their lists most in the last 24 hours",
          rows: t.map((x) => ({ f: x.f, line: `+${fmt(x.today)} shortlists today` })) } : null;
      }
      case "tomorrow": {
        const next = day;
        if (!next) return null;
        const by = new Map(p.map((x) => [x.f.s, x.shortlisted]));
        const seen = new Set<string>();
        const rows = SCREENINGS.filter((s) => festDay(s.start) === next && BY.get(s.slug))
          .sort((a, b) => (by.get(b.slug) ?? 0) - (by.get(a.slug) ?? 0))
          .filter((s) => (seen.has(s.slug) ? false : (seen.add(s.slug), true)))
          .slice(0, count)
          .map((s) => ({ f: BY.get(s.slug)!, tag: `${when(s.start)}  ·  ${s.venue}`, line: shortlisted(by.get(s.slug) ?? 0) }));
        return rows.length ? { title: `Most anticipated on ${dayLabel(next)}`, sub: "The screenings delegates are most looking forward to", rows } : null;
      }
      case "changes": {
        // everything IFFK announced for the day: new films in a slot, moved screenings, dropped ones
        const by = new Map(p.map((x) => [x.f.s, x.shortlisted]));
        const all = CHANGES.filter((c) => changeDay(c) === day).flatMap((c) => {
          if (c.cancelled) {
            const r = replacement(c), was = BY.get(c.slug!);
            if (r && BY.get(r.slug)) return [{ at: r.start, row: { f: BY.get(r.slug)!, tag: `${when(r.start)}  ·  ${r.venue}`, line: was ? `Replaces ${was.t}` : "New screening" } }];
            return was ? [{ at: c.was.start, row: { f: was, tag: `${when(c.was.start)}  ·  ${c.was.venue}`, line: "Cancelled" } }] : [];
          }
          const s = BY_ID[c.id], f = s && BY.get(s.slug);
          if (!f) return [];
          if (c.added) return [{ at: s.start, row: { f, tag: `${when(s.start)}  ·  ${s.venue}`, line: "New screening" } }];
          const from = festDay(c.was.start) !== festDay(s.start) ? `${dayLabel(festDay(c.was.start))}, ${when(c.was.start)}` : c.was.venue !== s.venue ? `${c.was.venue}, ${when(c.was.start)}` : when(c.was.start);
          return [{ at: s.start, row: { f, tag: `${when(s.start)}  ·  ${s.venue}`, line: `Moved from ${from}` } }];
        });
        // one entry per screening: a later notice about the same slot wins
        const seen = new Set<string>();
        const rows = all.reverse().filter((x) => { const k = x.row.tag + x.row.f.s; return seen.has(k) ? false : (seen.add(k), true); }).reverse()
          .sort((a, b) => a.at.localeCompare(b.at) || (by.get(b.row.f.s) ?? 0) - (by.get(a.row.f.s) ?? 0)).map((x) => x.row);
        if (!rows.length) return null;
        const shown = rows.slice(0, count);
        return { title: `Schedule update: ${dayLabel(day)}`, sub: "New screenings and changes announced by IFFK", rows: shown, unranked: true,
          more: rows.length > shown.length ? `+${rows.length - shown.length} more changes. See them all at iffk.app` : undefined };
      }
      case "last": {
        // films whose final festival screening falls on the day
        const lastOf = new Map<string, (typeof SCREENINGS)[number]>();
        for (const s of SCREENINGS) lastOf.set(s.slug, s); // sorted by start, so the last one wins
        const by = new Map(p.map((x) => [x.f.s, x.shortlisted]));
        const rows = [...lastOf.values()].filter((s) => festDay(s.start) === day && BY.get(s.slug) && day !== DAYS[DAYS.length - 1])
          .sort((a, b) => (by.get(b.slug) ?? 0) - (by.get(a.slug) ?? 0)).slice(0, count)
          .map((s) => ({ f: BY.get(s.slug)!, tag: `${when(s.start)}  ·  ${s.venue}`, line: `Final screening  ·  ${fmt(by.get(s.slug) ?? 0)} shortlisted it` }));
        return rows.length ? { title: `Last chance: ${dayLabel(day)}`, sub: "The final IFFK 2026 screening of each of these films", rows } : null;
      }
      case "late": {
        const by = new Map(p.map((x) => [x.f.s, x.shortlisted]));
        const rows = SCREENINGS.filter((s) => festDay(s.start) === day && BY.get(s.slug) && (isAfterMidnight(s.start) || s.start.slice(11, 16) >= "22:30"))
          .sort((a, b) => (by.get(b.slug) ?? 0) - (by.get(a.slug) ?? 0)).slice(0, count)
          .sort((a, b) => a.start.localeCompare(b.start))
          .map((s) => ({ f: BY.get(s.slug)!, tag: `${when(s.start)}  ·  ${s.venue}`, line: shortlisted(by.get(s.slug) ?? 0) }));
        return rows.length ? { title: `Late-night shows: ${dayLabel(day)}`, sub: "For the night owls: the late screenings delegates are keenest on", rows, unranked: true } : null;
      }
      case "malayalam": {
        const ml = (top?.films ?? []).filter((x) => x.f.l?.includes("Malayalam")).slice(0, count);
        return ml.length ? { title: "Top rated Malayalam films", sub: "Delegates' favourite Malayalam films at IFFK 2026 so far", rows: ml.map((x) => ({ f: x.f, line: `★ ${x.avg.toFixed(1)}/5  from ${x.n} ratings` })) } : null;
      }
      case "gems":
        return gems?.length ? { title: "Hidden gems", sub: "Loved around the world, still waiting to be discovered at IFFK",
          rows: gems.slice(0, count).map((g) => ({ f: g.f, line: `★ ${g.f.sc!.toFixed(1)}/10 online  ·  ${g.shortlisted ? `only ${g.shortlisted} shortlisted` : "not shortlisted yet"}` })) } : null;
      case "divisive": {
        const d = (stats?.polarizing ?? []).filter((x) => BY.get(x.slug)).slice(0, count);
        return d.length ? { title: "The most divisive films", sub: "The films delegates disagree about most",
          rows: d.map((x) => ({ f: BY.get(x.slug)!, line: `${x.loved} loved it, ${x.disliked} didn’t  ·  ★ ${x.avg.toFixed(1)}/5` })) } : null;
      }
      case "numbers": {
        const o = stats?.overview ?? {};
        const n = (k: string) => Number(o[k] ?? 0);
        const nums = [
          { n: fmt(n("devices")), label: "festival-goers planning with the app" },
          { n: fmt(n("shortlisted")), label: "films shortlisted" },
          { n: fmt(n("ratings")), label: "ratings given" },
          { n: fmt(n("reviews")), label: "reviews written" },
          { n: fmt(FILMS.length), label: "films in the programme" },
          { n: fmt(SCREENINGS.length), label: "screenings" },
        ];
        return stats ? { title: "IFFK 2026 in numbers", sub: "The festival so far, in the IFFK Planner app", numbers: nums } : null;
      }
    }
  }, [key, top, pulse, gems, stats, count, BY, day]);

  const site = "iffk.app";

  // draw whenever anything changes
  useEffect(() => {
    let live = true;
    (async () => {
      if (!canvas.current || !spec) return;
      setReady(false);
      await Promise.all([document.fonts.load(`64px ${SERIF}`), document.fonts.load(`600 30px ${SANS}`), document.fonts.load(`400 30px ${SANS}`), document.fonts.load(`800 30px ${SANS}`)]).catch(() => {});
      if (!live || !canvas.current) return;
      await draw(canvas.current, { ...spec, title: title ?? spec.title, sub: sub ?? spec.sub }, format, site, style);
      if (live) setReady(true);
    })();
    return () => { live = false; };
  }, [spec, title, sub, format, site, style]);

  const file = () => new Promise<File | null>((ok) => canvas.current!.toBlob((b) => ok(b ? new File([b], `iffk-planner-${key}-${style}-${format}.png`, { type: "image/png" }) : null), "image/png"));
  const download = async () => {
    const f = await file();
    if (!f) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const share = async () => {
    const f = await file();
    if (f && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch {} } else download();
  };

  const pick = (k: Key) => { setKey(k); setTitle(null); setSub(null); setDayPick(null); if (k === "changes") setCount(8); };
  const loading = (key === "top" && top === undefined) || (key !== "numbers" && key !== "divisive" && pulse === undefined);

  return (
    <section className="admin-card posts">
      <h2>Social media posts</h2>
      <p className="note">Made in your browser from the live numbers and downloaded straight away. Nothing is saved on the server.</p>
      <div className="posts-grid">
        <div className="posts-controls">
          <label>Template</label>
          <div className="posts-templates">
            {TEMPLATES.map((t) => <button key={t.key} className={`chip press${key === t.key ? " on" : ""}`} aria-pressed={key === t.key} onClick={() => pick(t.key)}>{t.label}</button>)}
          </div>
          {DAY_TEMPLATES.includes(key) && (
            <>
              <label>Day</label>
              <div className="posts-templates" role="group" aria-label="Day">
                {(key === "changes" ? changeDays : DAYS).map((d) => <button key={d} className={`chip press${d === day ? " on" : ""}`} aria-pressed={d === day} onClick={() => setDayPick(d)}>{dayLabel(d)}</button>)}
              </div>
            </>
          )}
          <label>Style</label>
          <div className="posts-templates" role="group" aria-label="Style">
            {STYLES.map((s) => <button key={s.key} className={`chip press${style === s.key ? " on" : ""}`} aria-pressed={style === s.key} onClick={() => setStyle(s.key)}>{s.label}</button>)}
          </div>
          <label>Format</label>
          <div className="seg" role="group" aria-label="Format">
            <button aria-pressed={format === "square"} onClick={() => setFormat("square")}>Square 1080 × 1080</button>
            <button aria-pressed={format === "story"} onClick={() => setFormat("story")}>Story 1080 × 1920</button>
          </div>
          {key !== "numbers" && (
            <>
              <label>Films</label>
              <div className="seg" role="group" aria-label="How many films">
                {[3, 5, 8].map((n) => <button key={n} aria-pressed={count === n} onClick={() => setCount(n)}>{key === "changes" || key === "late" ? n : `Top ${n}`}</button>)}
              </div>
            </>
          )}
          <label htmlFor="post-title">Headline</label>
          <input id="post-title" className="admin-input" value={title ?? spec?.title ?? ""} onChange={(e) => setTitle(e.target.value)} maxLength={60} />
          <label htmlFor="post-sub">Line under it</label>
          <input id="post-sub" className="admin-input" value={sub ?? spec?.sub ?? ""} onChange={(e) => setSub(e.target.value)} maxLength={110} />
          <div className="posts-actions">
            <button className="btn primary press" onClick={download} disabled={!spec || !ready}>Download PNG</button>
            <button className="btn quiet press" onClick={share} disabled={!spec || !ready}>Share</button>
          </div>
        </div>
        <div className={`posts-preview ${format}`}>
          {spec ? <canvas ref={canvas} aria-label="Post preview" /> : <p className="note">{loading ? "Loading the numbers…" : "Not enough data for this one yet."}</p>}
        </div>
      </div>
    </section>
  );
}

/* ---------------- drawing ---------------- */

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadImg(src?: string | null) {
  // only our own images: anything from another site would stop the canvas from being saved
  if (!src || !src.startsWith("/")) return Promise.resolve(null);
  if (!imgCache.has(src)) imgCache.set(src, new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }));
  return imgCache.get(src)!;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number) {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width <= maxW || !cur) cur = t;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > maxLines) {
    const kept = out.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (ctx.measureText(last + "…").width > maxW && last.length > 1) last = last.slice(0, -1);
    kept[maxLines - 1] = last.trimEnd() + "…";
    return kept;
  }
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ---------- styles ---------- */

type Theme = {
  label: string;
  title: string; text: string; dim: string; faint: string; accent: string; rank: string; rule: string; rowRule: string;
  head: (px: number) => string;      // headline font
  rowTitle: (px: number) => string;  // film-title font in lists
  number: (px: number) => string;    // big figures
  posterR: number;
  /** paints the background (and any frame); `hero` is the first film's poster, for styles that use it */
  bg: (ctx: CanvasRenderingContext2D, W: number, H: number, hero: HTMLImageElement | null) => void;
  /** a frosted or tinted panel behind a block of content, if the style has one */
  panel?: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void;
  card: { fill: string; stroke: string };
};

/** a soft wash of an image: drawn tiny and stretched, which blurs it the same in every browser */
function wash(ctx: CanvasRenderingContext2D, im: HTMLImageElement, W: number, H: number, alpha: number) {
  const tiny = document.createElement("canvas");
  tiny.width = 24; tiny.height = Math.round(24 * H / W);
  const t = tiny.getContext("2d")!;
  const s = Math.max(tiny.width / im.width, tiny.height / im.height);
  t.drawImage(im, (tiny.width - im.width * s) / 2, (tiny.height - im.height * s) / 2, im.width * s, im.height * s);
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.globalAlpha = alpha; ctx.drawImage(tiny, 0, 0, W, H); ctx.restore();
}
function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}

const THEMES = {
  classic: {
    label: "Classic",
    title: C.cream, text: C.cream, dim: C.dim, faint: C.faint, accent: C.gold, rank: C.gold, rule: "rgba(226,164,58,0.45)", rowRule: "rgba(239,230,207,0.10)",
    head: (px) => `${px}px ${SERIF}`, rowTitle: (px) => `${px}px ${SERIF}`, number: (px) => `${px}px ${SERIF}`,
    posterR: 8,
    bg: (ctx, W, H) => {
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
      const g = ctx.createRadialGradient(W * 0.3, 0, 40, W * 0.3, 0, H * 0.9);
      g.addColorStop(0, "rgba(30,74,76,0.95)"); g.addColorStop(1, "rgba(15,43,45,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // kasavu border: a thin gold double rule
      ctx.strokeStyle = C.gold; ctx.lineWidth = 2; ctx.strokeRect(36, 36, W - 72, H - 72);
      ctx.globalAlpha = 0.45; ctx.lineWidth = 1; ctx.strokeRect(46, 46, W - 92, H - 92); ctx.globalAlpha = 1;
    },
    card: { fill: "rgba(239,230,207,0.05)", stroke: "rgba(226,164,58,0.28)" },
  },
  glass: {
    label: "Glass",
    title: "#ffffff", text: "#ffffff", dim: "rgba(255,255,255,0.78)", faint: "rgba(255,255,255,0.55)", accent: "#ffd58a", rank: "rgba(255,255,255,0.92)", rule: "rgba(255,255,255,0.30)", rowRule: "rgba(255,255,255,0.16)",
    head: (px) => `700 ${px}px ${SANS}`, rowTitle: (px) => `650 ${px}px ${SANS}`, number: (px) => `700 ${px}px ${SANS}`,
    posterR: 14,
    bg: (ctx, W, H, hero) => {
      ctx.fillStyle = "#13262b"; ctx.fillRect(0, 0, W, H);
      if (hero) wash(ctx, hero, W, H, 0.7);
      // colour behind the glass: warm gold, festival teal and kumkum red, strong enough to tint even a grey poster
      glow(ctx, W * 0.92, H * 0.08, W * 0.85, "rgba(226,164,58,0.75)");
      glow(ctx, W * 0.02, H * 0.8, W * 0.9, "rgba(24,150,140,0.75)");
      glow(ctx, W * 0.65, H * 0.6, W * 0.55, "rgba(194,65,47,0.5)");
      ctx.fillStyle = "rgba(8,16,22,0.28)"; ctx.fillRect(0, 0, W, H);
      // a little shade behind the headline
      const top = ctx.createLinearGradient(0, 0, 0, H * 0.32);
      top.addColorStop(0, "rgba(6,12,16,0.45)"); top.addColorStop(1, "rgba(6,12,16,0)");
      ctx.fillStyle = top; ctx.fillRect(0, 0, W, H * 0.32);
    },
    panel: (ctx, x, y, w, h) => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.28)"; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
      roundRect(ctx, x, y, w, h, 32); ctx.fillStyle = "rgba(255,255,255,0.11)"; ctx.fill();
      ctx.restore();
      ctx.save(); roundRect(ctx, x, y, w, h, 32); ctx.clip();
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, "rgba(255,255,255,0.16)"); g.addColorStop(0.35, "rgba(255,255,255,0.04)"); g.addColorStop(1, "rgba(255,255,255,0.02)");
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      ctx.restore();
      roundRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, 32); ctx.strokeStyle = "rgba(255,255,255,0.32)"; ctx.lineWidth = 1.5; ctx.stroke();
    },
    card: { fill: "rgba(255,255,255,0.10)", stroke: "rgba(255,255,255,0.30)" },
  },
  paper: {
    label: "Paper",
    title: "#0f2b2d", text: "#14302f", dim: "rgba(15,43,45,0.68)", faint: "rgba(15,43,45,0.48)", accent: "#b23a2a", rank: "#b23a2a", rule: "rgba(15,43,45,0.35)", rowRule: "rgba(15,43,45,0.14)",
    head: (px) => `${px}px ${SERIF}`, rowTitle: (px) => `${px}px ${SERIF}`, number: (px) => `${px}px ${SERIF}`,
    posterR: 3,
    bg: (ctx, W, H) => {
      ctx.fillStyle = "#f3ecdc"; ctx.fillRect(0, 0, W, H);
      const g = ctx.createRadialGradient(W / 2, H * 0.4, W * 0.2, W / 2, H * 0.4, W);
      g.addColorStop(0, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(120,96,60,0.10)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // a printed programme's frame: a fine green rule inside a heavier one
      ctx.strokeStyle = "#173c3e"; ctx.lineWidth = 3; ctx.strokeRect(34, 34, W - 68, H - 68);
      ctx.lineWidth = 1; ctx.strokeRect(44, 44, W - 88, H - 88);
    },
    card: { fill: "rgba(15,43,45,0.04)", stroke: "rgba(15,43,45,0.25)" },
  },
  noir: {
    label: "Noir",
    title: "#f6f3ea", text: "#f6f3ea", dim: "rgba(246,243,234,0.66)", faint: "rgba(246,243,234,0.42)", accent: "#f2b544", rank: "#f2b544", rule: "rgba(246,243,234,0.18)", rowRule: "rgba(246,243,234,0.10)",
    head: (px) => `800 ${px}px ${SANS}`, rowTitle: (px) => `700 ${px}px ${SANS}`, number: (px) => `800 ${px}px ${SANS}`,
    posterR: 4,
    bg: (ctx, W, H) => {
      ctx.fillStyle = "#0b0b0c"; ctx.fillRect(0, 0, W, H);
      glow(ctx, W * 0.15, -H * 0.05, W * 0.9, "rgba(242,181,68,0.13)");
      // a single gold bar, like a marquee's edge
      ctx.fillStyle = "#f2b544"; ctx.fillRect(0, 0, W, 10);
    },
    card: { fill: "rgba(246,243,234,0.05)", stroke: "rgba(242,181,68,0.35)" },
  },
} satisfies Record<string, Theme>;
export type StyleKey = keyof typeof THEMES;
export const STYLES = Object.entries(THEMES).map(([key, t]) => ({ key: key as StyleKey, label: t.label }));

async function draw(cv: HTMLCanvasElement, spec: Spec, format: Format, site: string, styleKey: StyleKey = "classic") {
  const T: Theme = THEMES[styleKey];
  const [W, H] = SIZE[format];
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  const story = format === "story";
  const M = 84;
  const imgs = spec.rows?.length ? await Promise.all(spec.rows.map((r) => loadImg(r.f.p2 ?? r.f.p))) : [];
  const icon = await loadImg("/icons/icon-192.png");
  T.bg(ctx, W, H, imgs.find(Boolean) ?? null);

  // header
  let y = story ? 150 : 118;
  ctx.fillStyle = T.accent; ctx.font = `600 ${story ? 28 : 24}px ${SANS}`; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  ctx.fillText("IFFK 2026  ·  Thiruvananthapuram", M, y);
  y += story ? 92 : 78;
  // headline: shrink to fit one line (down to ~3/4 size); only then wrap to two
  const base = story ? 84 : 66;
  let size = base;
  ctx.font = T.head(size);
  while (size > base * 0.74 && ctx.measureText(spec.title).width > W - 2 * M) { size -= 2; ctx.font = T.head(size); }
  if (ctx.measureText(spec.title).width > W - 2 * M && !story) { size = Math.round(base * 0.74); ctx.font = T.head(size); }
  ctx.fillStyle = T.title;
  const tl = wrap(ctx, spec.title, W - 2 * M, 2);
  for (const l of tl) { ctx.fillText(l, M, y); y += size * 1.14; }
  ctx.fillStyle = T.dim; ctx.font = `400 ${story ? 32 : 27}px ${SANS}`;
  const sl = wrap(ctx, spec.sub, W - 2 * M, 2);
  y -= story ? 36 : 28;
  for (const l of sl) { y += story ? 44 : 37; ctx.fillText(l, M, y); }
  y += story ? 60 : 40;
  if (T.panel) y += story ? 20 : 14; // the panel's edge needs a little air below the subtitle

  const footTop = H - (story ? 230 : 176);

  if (spec.rows?.length) {
    const n = spec.rows.length;
    const moreH = spec.more ? (story ? 70 : 52) : 0;
    // a square post with a long list goes into two columns, so nothing has to shrink past reading size
    const cols = !story && n > 5 ? 2 : 1, perCol = Math.ceil(n / cols), colGap = 44;
    const colW = (W - 2 * M - colGap * (cols - 1)) / cols;
    const rowH = Math.min(story ? 250 : 170, (footTop - y - 20 - moreH) / perCol);
    const ph = rowH - (story ? 30 : 22), pw = Math.round(ph * 2 / 3);
    // type is sized to what has to fit beside the poster: the full block (time line, two title lines, director, note),
    // or, when that would go below 85%, a tighter one where the time and venue take the director's place
    const full = story ? 218 : 135, tight = story ? 128 : 97;
    const dense = ph / full < 0.85;
    const k = Math.max(0.6, Math.min(1, ph / (dense ? tight : full)));
    if (T.panel) T.panel(ctx, M - 30, y - 30, W - 2 * M + 60, perCol * rowH - (story ? 30 : 22) + 60 + moreH);
    spec.rows.forEach((r, i) => {
      const col = Math.floor(i / perCol), x0 = M + col * (colW + colGap), right = x0 + colW;
      const top = y + (i % perCol) * rowH;
      // rank, for lists that are a ranking
      ctx.textAlign = "left";
      if (!spec.unranked) {
        ctx.fillStyle = T.rank; ctx.font = T.number(Math.round((story ? 64 : 52) * k));
        ctx.fillText(String(i + 1), x0, top + ph / 2 + (story ? 22 : 18) * k);
      }
      // poster
      const px = spec.unranked ? x0 : x0 + (story ? 74 : 62) * Math.max(k, 0.8);
      ctx.save(); roundRect(ctx, px, top, pw, ph, T.posterR); ctx.clip();
      const im = imgs[i];
      if (im) {
        const s = Math.max(pw / im.width, ph / im.height), w = im.width * s, h = im.height * s;
        ctx.drawImage(im, px + (pw - w) / 2, top + (ph - h) / 2, w, h);
      } else { ctx.fillStyle = r.f.pc || C.deep; ctx.fillRect(px, top, pw, ph); }
      ctx.restore();
      if (styleKey === "paper") { roundRect(ctx, px, top, pw, ph, T.posterR); ctx.strokeStyle = "rgba(15,43,45,0.35)"; ctx.lineWidth = 1; ctx.stroke(); }
      // text, centred against the poster
      const tx = px + pw + (story ? 34 : 28), tw = right - tx;
      const z = (v: number) => Math.round(v * k);
      const fTag = `600 ${z(story ? 26 : 21)}px ${SANS}`, fTitle = T.rowTitle(z(story ? 42 : 34)), fMeta = `400 ${z(story ? 27 : 22)}px ${SANS}`, fLine = `600 ${z(story ? 28 : 23)}px ${SANS}`;
      const lhTag = z(story ? 40 : 31), lhTitle = z(story ? 50 : 38), lhMeta = z(story ? 38 : 29), lhLine = z(story ? 40 : 30);
      // a square post, or a crowded one, has no room for a separate time-and-venue line: it takes the director's place
      const tagLine = !!r.tag && story && !dense;
      ctx.font = fTitle;
      const room = Math.floor((ph - (tagLine ? lhTag : 0) - lhMeta - lhLine) / lhTitle);
      const lines = wrap(ctx, r.f.t, tw, dense ? 1 : Math.max(1, Math.min(2, room)));
      const block = (tagLine ? lhTag : 0) + lines.length * lhTitle + lhMeta + lhLine;
      let ty = top + Math.max(0, (ph - block) / 2);
      const put = (font: string, color: string, text: string, lh: number) => { ctx.font = font; ctx.fillStyle = color; ctx.fillText(text, tx, ty + lh * 0.78); ty += lh; };
      if (tagLine) { ctx.font = fTag; put(fTag, T.accent, wrap(ctx, r.tag!, tw, 1)[0], lhTag); }
      for (const l of lines) put(fTitle, T.text, l, lhTitle);
      ctx.font = fMeta; put(fMeta, T.dim, wrap(ctx, r.tag && !tagLine ? r.tag : meta(r.f), tw, 1)[0] ?? "", lhMeta);
      ctx.font = fLine; put(fLine, T.accent, wrap(ctx, r.line, tw, 1)[0] ?? "", lhLine);
      // hairline between rows
      if (i % perCol < perCol - 1 && i < n - 1) { ctx.strokeStyle = T.rowRule; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, top + rowH - (story ? 14 : 10)); ctx.lineTo(right, top + rowH - (story ? 14 : 10)); ctx.stroke(); }
    });
    if (spec.more) {
      ctx.fillStyle = T.dim; ctx.font = `400 ${story ? 28 : 22}px ${SANS}`;
      ctx.fillText(spec.more, M, y + perCol * rowH + (story ? 36 : 26));
    }
  } else if (spec.numbers?.length) {
    const cols = 2, rows = Math.ceil(spec.numbers.length / cols);
    const gap = story ? 28 : 22, cw = (W - 2 * M - gap) / cols;
    const ch = Math.min(story ? 330 : 200, (footTop - y - 20 - gap * (rows - 1)) / rows);
    spec.numbers.forEach((x, i) => {
      const cx = M + (i % cols) * (cw + gap), cy = y + Math.floor(i / cols) * (ch + gap);
      if (T.panel) T.panel(ctx, cx, cy, cw, ch);
      else { roundRect(ctx, cx, cy, cw, ch, 18); ctx.fillStyle = T.card.fill; ctx.fill(); ctx.strokeStyle = T.card.stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.fillStyle = T.accent; ctx.font = T.number(story ? 96 : 68);
      ctx.fillText(x.n, cx + 28, cy + (story ? 130 : 92));
      ctx.fillStyle = T.dim; ctx.font = `400 ${story ? 30 : 23}px ${SANS}`;
      wrap(ctx, x.label, cw - 56, 2).forEach((l, j) => ctx.fillText(l, cx + 28, cy + (story ? 190 : 132) + j * (story ? 38 : 29)));
    });
  }

  // footer: the app, where to get it, when the numbers are from
  const is = story ? 96 : 78, iy = footTop + (story ? 46 : 36);
  if (T.panel) T.panel(ctx, M - 30, iy - 26, W - 2 * M + 60, is + 52);
  else { ctx.strokeStyle = T.rule; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(M, footTop); ctx.lineTo(W - M, footTop); ctx.stroke(); }
  if (icon) { ctx.save(); roundRect(ctx, M, iy, is, is, is * 0.22); ctx.clip(); ctx.drawImage(icon, M, iy, is, is); ctx.restore(); }
  const fx = M + is + 24;
  ctx.fillStyle = T.title; ctx.font = T.head(story ? 40 : 32); ctx.fillText("IFFK Planner", fx, iy + (story ? 42 : 34));
  ctx.fillStyle = T.dim; ctx.font = `400 ${story ? 28 : 23}px ${SANS}`; ctx.fillText("Plan your festival at", fx, iy + (story ? 84 : 68));
  const lead = ctx.measureText("Plan your festival at ").width;
  ctx.fillStyle = T.accent; ctx.font = `600 ${story ? 28 : 23}px ${SANS}`; ctx.fillText(site, fx + lead, iy + (story ? 84 : 68));
  ctx.textAlign = "right"; ctx.fillStyle = T.faint; ctx.font = `400 ${story ? 22 : 19}px ${SANS}`;
  ctx.fillText(`As of ${stamp()}`, W - M, iy + (story ? 84 : 68));
  ctx.textAlign = "left";
}
