"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { FILMS } from "@/lib/data";
import { useAudienceTop } from "@/lib/audience";
import { usePulse } from "@/lib/pulse";
import { useGems } from "@/components/gems";
import { SCREENINGS, dayLabel, festDay, timeLabel, todayFestDay } from "@/lib/schedule";
import type { IndexFilm } from "@/lib/types";

/**
 * Social media posts, drawn in the browser from the live numbers and downloaded straight away as PNG.
 * Nothing is uploaded or stored. One calm house style: backwater green, kasavu cream, a thin gold double border.
 */

type Row = { f: IndexFilm; line: string; tag?: string };
type Spec = { title: string; sub: string; rows?: Row[]; numbers?: { n: string; label: string }[] };
type Format = "square" | "story";
const SIZE: Record<Format, [number, number]> = { square: [1080, 1080], story: [1080, 1920] };

const C = { bg: "#0f2b2d", deep: "#173c3e", cream: "#efe6cf", dim: "rgba(239,230,207,0.68)", faint: "rgba(239,230,207,0.42)", gold: "#e2a43a" };
const SERIF = '"Young Serif", Georgia, serif';
const SANS = '"Familjen Grotesk Variable", "Familjen Grotesk", system-ui, sans-serif';

const fmt = (n: number) => n.toLocaleString("en-IN");
const meta = (f: IndexFilm) => [f.d[0], f.c[0], f.y].filter(Boolean).join("  ·  ");
const stamp = () => new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).replace("am", "AM").replace("pm", "PM");

type Stats = { overview: Record<string, number | null>; polarizing: { slug: string; title: string; n: number; avg: number; loved: number; disliked: number }[] } | null;

const TEMPLATES = [
  { key: "top", label: "Top rated by delegates" },
  { key: "shortlisted", label: "Most shortlisted" },
  { key: "trending", label: "Trending today" },
  { key: "tomorrow", label: "Most anticipated next day" },
  { key: "gems", label: "Hidden gems" },
  { key: "divisive", label: "Most divisive" },
  { key: "numbers", label: "Festival in numbers" },
] as const;
type Key = (typeof TEMPLATES)[number]["key"];

export function PostsTab({ stats }: { stats: Stats }) {
  const top = useAudienceTop();
  const pulse = usePulse();
  const gems = useGems();
  const [key, setKey] = useState<Key>("top");
  const [format, setFormat] = useState<Format>("square");
  const [count, setCount] = useState(5);
  const [title, setTitle] = useState<string | null>(null); // null = the template's own title
  const [sub, setSub] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  const BY = useMemo(() => new Map(FILMS.map((f) => [f.s, f])), []);
  const spec: Spec | null = useMemo(() => {
    const p = pulse?.films ?? [];
    switch (key) {
      case "top":
        return top?.films.length ? { title: "Top rated by delegates", sub: "The films festival-goers rate highest in the IFFK Planner app",
          rows: top.films.slice(0, count).map((t) => ({ f: t.f, line: `★ ${t.avg.toFixed(1)}/5  from ${t.n} ratings` })) } : null;
      case "shortlisted":
        return p.length ? { title: "Most shortlisted films", sub: "The films most delegates have on their Must see and Maybe lists",
          rows: [...p].sort((a, b) => b.shortlisted - a.shortlisted).slice(0, count).map((x) => ({ f: x.f, line: `${fmt(x.shortlisted)} delegates shortlisted it` })) } : null;
      case "trending": {
        const t = [...p].filter((x) => x.today > 0).sort((a, b) => b.today - a.today || b.shortlisted - a.shortlisted).slice(0, count);
        return t.length ? { title: "Trending today", sub: "The films delegates added to their lists most in the last 24 hours",
          rows: t.map((x) => ({ f: x.f, line: `+${fmt(x.today)} shortlists today` })) } : null;
      }
      case "tomorrow": {
        const days = [...new Set(SCREENINGS.map((s) => festDay(s.start)))];
        const today = todayFestDay() ?? new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
        const next = days.find((d) => d > today);
        if (!next) return null;
        const by = new Map(p.map((x) => [x.f.s, x.shortlisted]));
        const seen = new Set<string>();
        const rows = SCREENINGS.filter((s) => festDay(s.start) === next && BY.get(s.slug))
          .sort((a, b) => (by.get(b.slug) ?? 0) - (by.get(a.slug) ?? 0))
          .filter((s) => (seen.has(s.slug) ? false : (seen.add(s.slug), true)))
          .slice(0, count)
          .map((s) => ({ f: BY.get(s.slug)!, tag: `${timeLabel(s.start)}  ·  ${s.venue}`, line: `${fmt(by.get(s.slug) ?? 0)} delegates shortlisted it` }));
        return rows.length ? { title: `Most anticipated on ${dayLabel(next)}`, sub: "The screenings delegates are most looking forward to", rows } : null;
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
  }, [key, top, pulse, gems, stats, count, BY]);

  const site = "iffk.app";

  // draw whenever anything changes
  useEffect(() => {
    let live = true;
    (async () => {
      if (!canvas.current || !spec) return;
      setReady(false);
      await Promise.all([document.fonts.load(`64px ${SERIF}`), document.fonts.load(`600 30px ${SANS}`), document.fonts.load(`400 30px ${SANS}`)]).catch(() => {});
      if (!live || !canvas.current) return;
      await draw(canvas.current, { ...spec, title: title ?? spec.title, sub: sub ?? spec.sub }, format, site);
      if (live) setReady(true);
    })();
    return () => { live = false; };
  }, [spec, title, sub, format, site]);

  const file = () => new Promise<File | null>((ok) => canvas.current!.toBlob((b) => ok(b ? new File([b], `iffk-planner-${key}-${format}.png`, { type: "image/png" }) : null), "image/png"));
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

  const pick = (k: Key) => { setKey(k); setTitle(null); setSub(null); };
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
          <label>Format</label>
          <div className="seg" role="group" aria-label="Format">
            <button aria-pressed={format === "square"} onClick={() => setFormat("square")}>Square 1080 × 1080</button>
            <button aria-pressed={format === "story"} onClick={() => setFormat("story")}>Story 1080 × 1920</button>
          </div>
          {key !== "numbers" && (
            <>
              <label>Films</label>
              <div className="seg" role="group" aria-label="How many films">
                {[3, 5].map((n) => <button key={n} aria-pressed={count === n} onClick={() => setCount(n)}>Top {n}</button>)}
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

async function draw(cv: HTMLCanvasElement, spec: Spec, format: Format, site: string) {
  const [W, H] = SIZE[format];
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  const story = format === "story";
  const M = 84;

  // background: deep backwater, a soft glow from the top
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.3, 0, 40, W * 0.3, 0, H * 0.9);
  g.addColorStop(0, "rgba(30,74,76,0.95)"); g.addColorStop(1, "rgba(15,43,45,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // kasavu border: a thin gold double rule
  ctx.strokeStyle = C.gold; ctx.lineWidth = 2; ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.globalAlpha = 0.45; ctx.lineWidth = 1; ctx.strokeRect(46, 46, W - 92, H - 92); ctx.globalAlpha = 1;

  // header
  let y = story ? 150 : 118;
  ctx.fillStyle = C.gold; ctx.font = `600 ${story ? 28 : 24}px ${SANS}`; ctx.textBaseline = "alphabetic";
  ctx.fillText("IFFK 2026  ·  Thiruvananthapuram", M, y);
  y += story ? 92 : 78;
  // headline: shrink to fit one line (down to ~3/4 size); only then wrap to two
  const base = story ? 84 : 66;
  let size = base;
  ctx.font = `${size}px ${SERIF}`;
  while (size > base * 0.74 && ctx.measureText(spec.title).width > W - 2 * M) { size -= 2; ctx.font = `${size}px ${SERIF}`; }
  if (ctx.measureText(spec.title).width > W - 2 * M && !story) { size = Math.round(base * 0.74); ctx.font = `${size}px ${SERIF}`; }
  ctx.fillStyle = C.cream;
  const tl = wrap(ctx, spec.title, W - 2 * M, 2);
  for (const l of tl) { ctx.fillText(l, M, y); y += size * 1.14; }
  ctx.fillStyle = C.dim; ctx.font = `400 ${story ? 32 : 27}px ${SANS}`;
  const sl = wrap(ctx, spec.sub, W - 2 * M, 2);
  y -= story ? 36 : 28;
  for (const l of sl) { y += story ? 44 : 37; ctx.fillText(l, M, y); }
  y += story ? 60 : 40;

  const footTop = H - (story ? 230 : 176);

  if (spec.rows?.length) {
    const n = spec.rows.length;
    const rowH = Math.min(story ? 250 : 170, (footTop - y - 20) / n);
    const ph = rowH - (story ? 30 : 22), pw = Math.round(ph * 2 / 3);
    const imgs = await Promise.all(spec.rows.map((r) => loadImg(r.f.p2 ?? r.f.p)));
    spec.rows.forEach((r, i) => {
      const top = y + i * rowH;
      // rank
      ctx.fillStyle = C.gold; ctx.font = `${story ? 64 : 52}px ${SERIF}`; ctx.textAlign = "left";
      ctx.fillText(String(i + 1), M, top + ph / 2 + (story ? 22 : 18));
      // poster
      const px = M + (story ? 74 : 62);
      ctx.save(); roundRect(ctx, px, top, pw, ph, 8); ctx.clip();
      const im = imgs[i];
      if (im) {
        const s = Math.max(pw / im.width, ph / im.height), w = im.width * s, h = im.height * s;
        ctx.drawImage(im, px + (pw - w) / 2, top + (ph - h) / 2, w, h);
      } else { ctx.fillStyle = r.f.pc || C.deep; ctx.fillRect(px, top, pw, ph); }
      ctx.restore();
      // text, centred against the poster
      const tx = px + pw + (story ? 34 : 28), tw = W - M - tx;
      const fTag = `600 ${story ? 26 : 21}px ${SANS}`, fTitle = `${story ? 42 : 34}px ${SERIF}`, fMeta = `400 ${story ? 27 : 22}px ${SANS}`, fLine = `600 ${story ? 28 : 23}px ${SANS}`;
      const lhTag = story ? 40 : 31, lhTitle = story ? 50 : 38, lhMeta = story ? 38 : 29, lhLine = story ? 40 : 30;
      // a square post has no room for a separate time-and-venue line: it takes the director's place
      const tagLine = !!r.tag && story;
      ctx.font = fTitle;
      const room = Math.floor((ph - (tagLine ? lhTag : 0) - lhMeta - lhLine) / lhTitle);
      const lines = wrap(ctx, r.f.t, tw, Math.max(1, Math.min(2, room)));
      const block = (tagLine ? lhTag : 0) + lines.length * lhTitle + lhMeta + lhLine;
      let ty = top + Math.max(0, (ph - block) / 2);
      const put = (font: string, color: string, text: string, lh: number) => { ctx.font = font; ctx.fillStyle = color; ctx.fillText(text, tx, ty + lh * 0.78); ty += lh; };
      if (tagLine) { ctx.font = fTag; put(fTag, C.gold, wrap(ctx, r.tag!, tw, 1)[0], lhTag); }
      for (const l of lines) put(fTitle, C.cream, l, lhTitle);
      ctx.font = fMeta; put(fMeta, C.dim, wrap(ctx, r.tag && !tagLine ? r.tag : meta(r.f), tw, 1)[0] ?? "", lhMeta);
      ctx.font = fLine; put(fLine, C.gold, wrap(ctx, r.line, tw, 1)[0] ?? "", lhLine);
      // hairline between rows
      if (i < n - 1) { ctx.strokeStyle = "rgba(239,230,207,0.10)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, top + rowH - (story ? 14 : 10)); ctx.lineTo(W - M, top + rowH - (story ? 14 : 10)); ctx.stroke(); }
    });
  } else if (spec.numbers?.length) {
    const cols = 2, rows = Math.ceil(spec.numbers.length / cols);
    const gap = story ? 28 : 22, cw = (W - 2 * M - gap) / cols;
    const ch = Math.min(story ? 330 : 200, (footTop - y - 20 - gap * (rows - 1)) / rows);
    spec.numbers.forEach((x, i) => {
      const cx = M + (i % cols) * (cw + gap), cy = y + Math.floor(i / cols) * (ch + gap);
      roundRect(ctx, cx, cy, cw, ch, 18); ctx.fillStyle = "rgba(239,230,207,0.05)"; ctx.fill();
      ctx.strokeStyle = "rgba(226,164,58,0.28)"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = C.gold; ctx.font = `${story ? 96 : 68}px ${SERIF}`;
      ctx.fillText(x.n, cx + 28, cy + (story ? 130 : 92));
      ctx.fillStyle = C.dim; ctx.font = `400 ${story ? 30 : 23}px ${SANS}`;
      wrap(ctx, x.label, cw - 56, 2).forEach((l, j) => ctx.fillText(l, cx + 28, cy + (story ? 190 : 132) + j * (story ? 38 : 29)));
    });
  }

  // footer: the app, where to get it, when the numbers are from
  ctx.strokeStyle = "rgba(226,164,58,0.45)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(M, footTop); ctx.lineTo(W - M, footTop); ctx.stroke();
  const icon = await loadImg("/icons/icon-192.png");
  const is = story ? 96 : 78, iy = footTop + (story ? 46 : 36);
  if (icon) { ctx.save(); roundRect(ctx, M, iy, is, is, is * 0.22); ctx.clip(); ctx.drawImage(icon, M, iy, is, is); ctx.restore(); }
  const fx = M + is + 24;
  ctx.fillStyle = C.cream; ctx.font = `${story ? 40 : 32}px ${SERIF}`; ctx.fillText("IFFK Planner", fx, iy + (story ? 42 : 34));
  ctx.fillStyle = C.dim; ctx.font = `400 ${story ? 28 : 23}px ${SANS}`; ctx.fillText("Plan your festival at", fx, iy + (story ? 84 : 68));
  const lead = ctx.measureText("Plan your festival at ").width;
  ctx.fillStyle = C.gold; ctx.font = `600 ${story ? 28 : 23}px ${SANS}`; ctx.fillText(site, fx + lead, iy + (story ? 84 : 68));
  ctx.textAlign = "right"; ctx.fillStyle = C.faint; ctx.font = `400 ${story ? 22 : 19}px ${SANS}`;
  ctx.fillText(`As of ${stamp()}`, W - M, iy + (story ? 84 : 68));
  ctx.textAlign = "left";
}
