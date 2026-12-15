"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BY_SLUG } from "@/lib/data";
import { useStore } from "@/lib/store";
import { track } from "@/lib/track";
import type { IndexFilm } from "@/lib/types";
import { photoSrc } from "./avatar";
import {
  JPEG_Q, LOOKS, SANS, SCALE, SERIF, SIZE, STYLES, drawStars, fitQuote, footer, loadImg, pickLine, rr, starsWidth, wrap,
  type Format, type Look, type StyleKey,
} from "./sharereview";
import { Sheet, toast } from "./ui";

/**
 * "My IFFK 2026": the films you saw as one picture to share, with how many, how many hours, how many countries and
 * languages, and your top film with a line from what you wrote. Made on the phone from your own list; nothing is uploaded.
 */

export type Recap = {
  films: IndexFilm[]; minutes: number; countries: number; languages: number;
  top: { f: IndexFilm; stars: number; line: string } | null; avg: number | null;
};

/** What you saw, best rated first. */
export function useRecap(): Recap {
  const list = useStore((s) => s.list);
  const reviews = useStore((s) => s.me?.reviews);
  return useMemo(() => {
    const seen = Object.entries(list).filter(([slug, e]) => e.pick === "seen" && BY_SLUG[slug])
      .map(([slug, e]) => ({ f: BY_SLUG[slug], stars: e.stars ?? 0, note: (reviews?.[slug]?.body ?? e.note ?? "").trim(), added: e.added ?? 0 }))
      .sort((a, b) => b.stars - a.stars || Number(!!b.note) - Number(!!a.note) || (b.f.sc ?? 0) - (a.f.sc ?? 0) || a.added - b.added);
    const rated = seen.filter((x) => x.stars > 0);
    const t = seen[0];
    return {
      films: seen.map((x) => x.f),
      minutes: seen.reduce((n, x) => n + (x.f.rt ?? 0), 0),
      countries: new Set(seen.flatMap((x) => x.f.c)).size,
      languages: new Set(seen.flatMap((x) => x.f.l)).size,
      top: t && t.stars > 0 ? { f: t.f, stars: t.stars, line: t.note ? pickLine(t.note) : "" } : null,
      avg: rated.length ? rated.reduce((n, x) => n + x.stars, 0) / rated.length : null,
    };
  }, [list, reviews]);
}

export const hoursLabel = (min: number) => (min >= 60 ? `${Math.round(min / 60)}h` : `${min}m`);

export function RecapSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const r = useRecap();
  const me = useStore((s) => s.me);
  const name = (me?.name || me?.account?.name || "").trim();
  const photo = me?.account ? photoSrc(me?.photo?.rid, me?.photo?.v) : undefined;
  const [format, setFormat] = useState<Format>("story");
  const [style, setStyle] = useState<StyleKey>("classic");
  const [showName, setShowName] = useState(true);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const log = (action: string) => track("recap", null, `${action}:${format}:${style}`, r.films.length);
  const logRef = useRef(log);
  logRef.current = log;
  useEffect(() => { if (open) logRef.current("open"); }, [open]);

  useEffect(() => {
    if (!open || !r.films.length) return;
    let live = true;
    setReady(false);
    const t = setTimeout(async () => {
      await Promise.all([document.fonts.load(`48px ${SERIF}`), document.fonts.load(`600 30px ${SANS}`), document.fonts.load(`800 30px ${SANS}`)]).catch(() => {});
      if (!live || !canvas.current) return;
      await drawRecap(canvas.current, r, showName ? name : "", showName ? photo : undefined, format, style);
      if (live) setReady(true);
    }, 80);
    return () => { live = false; clearTimeout(t); };
  }, [open, r, name, photo, showName, format, style]);

  const n = r.films.length;
  const fileName = `my-iffk-2026-${format}.jpg`;
  const caption = `My IFFK 2026: ${n} ${n === 1 ? "film" : "films"}, ${hoursLabel(r.minutes).replace("h", " hours").replace("m", " minutes")} of cinema from ${r.countries} ${r.countries === 1 ? "country" : "countries"}. Plan yours at https://iffk.app`;
  const blob = () => new Promise<Blob | null>((ok) => (canvas.current ? canvas.current.toBlob(ok, "image/jpeg", JPEG_Q) : ok(null)));
  const download = async (how = "save") => {
    log(how);
    const b = await blob();
    if (!b) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = fileName; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Image saved");
  };
  const share = async () => {
    const b = await blob();
    if (!b) return;
    const file = new File([b], fileName, { type: "image/jpeg" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text: caption }); log("share"); }
      catch (err) { if ((err as Error)?.name !== "AbortError") download("save-fallback"); else log("cancel"); }
    } else {
      await download("save-fallback");
      toast("Image saved. Post it from your gallery to Instagram, Facebook or anywhere else.");
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="My IFFK 2026">
      <div className="sharecard">
        {!n ? <p className="note">Mark films as Seen (or rate them) and your festival in one picture appears here.</p> : (
          <>
            <div className={`sharecard-preview ${format}`}>
              <canvas ref={canvas} aria-label="Preview of your IFFK 2026 recap picture" />
            </div>
            <div className="sharecard-opts">
              <div className="seg" role="group" aria-label="Shape">
                <button aria-pressed={format === "story"} onClick={() => setFormat("story")}>Story</button>
                <button aria-pressed={format === "post"} onClick={() => setFormat("post")}>Post</button>
              </div>
              <div className="seg" role="group" aria-label="Style">
                {STYLES.map((s) => <button key={s.key} aria-pressed={style === s.key} onClick={() => setStyle(s.key)}>{s.label}</button>)}
              </div>
            </div>
            {name && (
              <label className="sharecard-toggle">
                <input type="checkbox" checked={showName} onChange={(ev) => setShowName(ev.target.checked)} /> Show my name{photo ? " and photo" : ""}
              </label>
            )}
            <p className="note" style={{ margin: 0 }}>Made from the films you marked as Seen. Rate them to choose your top film.</p>
            <button className="btn primary block press" onClick={share} disabled={!ready}>Share</button>
            <div className="sharecard-more">
              <button className="btn quiet press" onClick={() => download()} disabled={!ready}>Save image</button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- drawing ---------- */

/** Posters in a grid, each filling its cell (cropped, not squeezed); "+N" on the last when there are more. */
function grid(ctx: CanvasRenderingContext2D, L: Look, films: IndexFilm[], ims: (HTMLImageElement | null)[], more: number, x: number, y: number, w: number, h: number) {
  const k = films.length;
  const cols = k <= 1 ? 1 : k <= 4 ? 2 : 3;
  const rows = Math.ceil(k / cols);
  const g = k <= 4 ? 22 : 16;
  let cw = (w - (cols - 1) * g) / cols, ch = cw * 1.48;
  if (rows * ch + (rows - 1) * g > h) { ch = (h - (rows - 1) * g) / rows; cw = ch / 1.48; }
  const gw = cols * cw + (cols - 1) * g, gh = rows * ch + (rows - 1) * g;
  const x0 = x + (w - gw) / 2, y0 = y + (h - gh) / 2;
  films.forEach((f, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    // a short last row is centred
    const inRow = r === rows - 1 ? k - r * cols : cols;
    const rowX = x0 + (gw - (inRow * cw + (inRow - 1) * g)) / 2;
    const px = rowX + c * (cw + g), py = y0 + r * (ch + g);
    const im = ims[i];
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
    rr(ctx, px, py, cw, ch, L.posterR); ctx.fillStyle = f.pc || "#173c3e"; ctx.fill();
    ctx.restore();
    ctx.save(); rr(ctx, px, py, cw, ch, L.posterR); ctx.clip();
    if (im) {
      const s = Math.max(cw / im.width, ch / im.height);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(im, px + (cw - im.width * s) / 2, py + (ch - im.height * s) / 2, im.width * s, im.height * s);
    } else {
      ctx.fillStyle = "#efe6cf"; ctx.font = `${Math.round(cw / 8)}px ${SERIF}`; ctx.textAlign = "center";
      wrap(ctx, f.t, cw - 30, 4).forEach((l, j) => ctx.fillText(l, px + cw / 2, py + ch * 0.4 + j * (cw / 6.5)));
      ctx.textAlign = "left";
    }
    if (more > 0 && i === k - 1) {
      ctx.fillStyle = "rgba(10,20,22,0.66)"; ctx.fillRect(px, py, cw, ch);
      ctx.fillStyle = "#fff"; ctx.font = `${Math.round(cw / 4)}px ${SERIF}`; ctx.textAlign = "center";
      ctx.fillText(`+${more + 1}`, px + cw / 2, py + ch / 2 + cw / 12); ctx.textAlign = "left";
    }
    ctx.restore();
    rr(ctx, px, py, cw, ch, L.posterR); ctx.strokeStyle = L.posterEdge ?? "rgba(255,255,255,0.14)"; ctx.lineWidth = 1.5; ctx.stroke();
  });
}

async function drawRecap(cv: HTMLCanvasElement, r: Recap, name: string, photo: string | undefined, format: Format, style: StyleKey) {
  const [W, H] = SIZE[format];
  const L = LOOKS[style];
  const story = format === "story";
  cv.width = Math.round(W * SCALE); cv.height = Math.round(H * SCALE);
  const ctx = cv.getContext("2d")!;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  const cap = story ? 9 : 6;
  const shown = r.films.slice(0, cap), more = r.films.length - shown.length;
  const [ims, face, icon, topIm] = await Promise.all([
    Promise.all(shown.map((f) => loadImg(f.p2 ?? f.p))), loadImg(photo), loadImg("/icons/icon-192.png"), loadImg(r.films[0]?.p2 ?? r.films[0]?.p),
  ]);
  L.bg(ctx, W, H, topIm, r.films[0]?.pc);

  const M = story ? 80 : 70;
  const footTop = H - (story ? 150 : 124);
  let y = story ? 96 : 70;

  // who and what
  ctx.textAlign = "center";
  if (face) {
    const d = story ? 120 : 84;
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, y + d / 2, d / 2, 0, Math.PI * 2); ctx.clip();
    const s = Math.max(d / face.width, d / face.height);
    ctx.drawImage(face, W / 2 - face.width * s / 2, y + d / 2 - face.height * s / 2, face.width * s, face.height * s); ctx.restore();
    ctx.beginPath(); ctx.arc(W / 2, y + d / 2, d / 2 - 1, 0, Math.PI * 2); ctx.strokeStyle = L.rule; ctx.lineWidth = 2; ctx.stroke();
    y += d + (story ? 26 : 18);
  }
  ctx.fillStyle = L.accent; ctx.font = `600 ${story ? 28 : 24}px ${SANS}`;
  y += story ? 28 : 24; ctx.fillText("IFFK 2026  ·  Thiruvananthapuram", W / 2, y);
  const first = name.split(/\s+/)[0];
  const head = first ? `${first}’s festival` : "My festival";
  let hs = story ? 84 : 66;
  ctx.font = L.head(hs);
  while (ctx.measureText(head).width > W - 2 * M && hs > 44) { hs -= 4; ctx.font = L.head(hs); }
  y += Math.round(hs * 1.15); ctx.fillStyle = L.text; ctx.fillText(head, W / 2, y);
  ctx.textAlign = "left";

  // the numbers
  const stats: [string, string][] = [
    [String(r.films.length), r.films.length === 1 ? "film" : "films"],
    [hoursLabel(r.minutes), "of cinema"],
    [String(r.countries), r.countries === 1 ? "country" : "countries"],
    [String(r.languages), r.languages === 1 ? "language" : "languages"],
  ];
  const statsH = story ? 150 : 124;

  // the top film: title, stars and (in a story) a line from what you wrote
  const t = r.top;
  let topH = 0, q: ReturnType<typeof fitQuote> | null = null, tLines: string[] = [];
  const ts = story ? 50 : 40;
  if (t) {
    ctx.font = L.head(ts); tLines = wrap(ctx, t.f.t, W - 2 * M, 2);
    topH = 34 + tLines.length * Math.round(ts * 1.15) + 14 + (story ? 52 : 44);
    if (story && t.line) { q = fitQuote(ctx, L, `“${t.line}”`, W - 2 * M - (L.panel ? 60 : 0), 3 * 50, 38, 32); topH += q.lines.length * q.lh + 12; }
    topH += L.panel ? 40 : 0;
  }

  // the posters get the room left in between
  const gTop = y + (story ? 46 : 34);
  const gH = footTop - 30 - topH - (t ? (story ? 40 : 30) : 0) - statsH - (story ? 40 : 30) - gTop;
  grid(ctx, L, shown, ims, more, M, gTop, W - 2 * M, gH);
  y = gTop + gH + (story ? 40 : 30);

  if (L.panel) L.panel(ctx, M - 10, y - 10, W - 2 * M + 20, statsH + 10);
  const cw = (W - 2 * M) / 4;
  stats.forEach(([v, label], i) => {
    const cx = M + cw * i + cw / 2;
    ctx.textAlign = "center";
    ctx.fillStyle = L.text; ctx.font = L.head(story ? 70 : 56); ctx.fillText(v, cx, y + (story ? 80 : 64));
    ctx.fillStyle = L.dim; ctx.font = `500 ${story ? 26 : 22}px ${SANS}`; ctx.fillText(label, cx, y + (story ? 122 : 100));
    if (i && !L.panel) { ctx.strokeStyle = L.rule; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(M + cw * i, y + 22); ctx.lineTo(M + cw * i, y + statsH - 22); ctx.stroke(); }
  });
  ctx.textAlign = "left";
  y += statsH + (story ? 40 : 30);

  if (t) {
    if (L.panel) L.panel(ctx, M - 10, y - 10, W - 2 * M + 20, topH);
    ctx.textAlign = "center";
    ctx.fillStyle = L.accent; ctx.font = `600 ${story ? 26 : 22}px ${SANS}`; y += 26; ctx.fillText("My top film", W / 2, y);
    ctx.fillStyle = L.text; ctx.font = L.head(ts);
    for (const l of tLines) { y += Math.round(ts * 1.15); ctx.fillText(l, W / 2, y - 6); }
    const sr = story ? 24 : 20;
    y += 14;
    drawStars(ctx, L, (W - starsWidth(sr) + sr * 2) / 2 - sr, y + sr, sr, t.stars);
    y += story ? 52 : 44;
    if (q) {
      ctx.fillStyle = L.dim; ctx.font = L.quote(q.size);
      for (const l of q.lines) { y += q.lh; ctx.fillText(l, W / 2, y - q.lh * 0.28); }
    }
    ctx.textAlign = "left";
  }

  ctx.strokeStyle = L.rule; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(W / 2 - 160, footTop - 6); ctx.lineTo(W / 2 + 160, footTop - 6); ctx.stroke();
  footer(ctx, L, icon, 0, footTop + (story ? 30 : 22), story ? 62 : 56, true, W);
}
