"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BY_SLUG } from "@/lib/data";
import { useStore } from "@/lib/store";
import { fmtStars } from "@/lib/stars";
import { TAG_INFO } from "@/lib/tags";
import { track } from "@/lib/track";
import type { IndexFilm } from "@/lib/types";
import { photoSrc } from "./avatar";
import { Sheet, toast } from "./ui";

/**
 * Share your review as a picture: the film's poster as large as the format allows, your stars, your name and one line
 * from your review, drawn on the phone and handed to the share sheet (Instagram, Facebook, WhatsApp…). Nothing is uploaded.
 */

type Format = "story" | "post";
const SIZE: Record<Format, [number, number]> = { story: [1080, 1920], post: [1080, 1350] };
const C = { bg: "#0f2b2d", cream: "#efe6cf", dim: "rgba(239,230,207,0.7)", faint: "rgba(239,230,207,0.45)", gold: "#e2a43a", empty: "rgba(239,230,207,0.22)" };
const SERIF = '"Young Serif", Georgia, serif';
const SANS = '"Familjen Grotesk Variable", "Familjen Grotesk", system-ui, sans-serif';
const MAX_LINE = 220;

/* ---------- choosing the line ---------- */

/** The review without its hashtags, tidied. */
const clean = (t: string) => t.replace(/#([A-Za-z]+)/g, (m, w) => (TAG_INFO[w.toLowerCase()] ? "" : m)).replace(/[ \t]+/g, " ").replace(/\s+([.,!?])/g, "$1").trim();

/** The review's sentences, in order. */
export function sentences(text: string) {
  return clean(text)
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.replace(/[^\p{L}\p{N}]/gu, "").length >= 3);
}

const STRONG = /\b(masterpiece|masterful|stunning|beautiful|beautifully|brilliant|powerful|haunting|moving|unforgettable|devastating|gorgeous|breathtaking|must[- ]see|best|loved|love|perfect|remarkable|extraordinary|tender|poetic|gripping|hilarious|heartbreaking|disappointing|boring|overrated|dull|mess|waste)\b/gi;

/** The line most worth putting on a picture: a full sentence of quotable length, with strong words, early on. */
export function pickLine(text: string) {
  const all = sentences(text);
  if (!all.length) return "";
  let best = all[0], top = -Infinity;
  all.forEach((s, i) => {
    const n = s.length;
    let score = n < 25 ? -6 + n / 5 : n > 170 ? 6 - (n - 170) / 15 : 10 - Math.abs(n - 90) / 25;
    score += 2.5 * Math.min(2, (s.match(STRONG) ?? []).length);
    if (s.endsWith("!")) score += 0.6;
    score -= i * 0.35;
    if (score > top) { top = score; best = s; }
  });
  return trim(best);
}

const trim = (s: string) => {
  if (s.length <= MAX_LINE) return s;
  const cut = s.slice(0, MAX_LINE - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 120)).replace(/[,;:\s]+$/, "") + "…";
};

/* ---------- the sheet ---------- */

export function ShareReviewSheet({ slug, open, onClose }: { slug: string; open: boolean; onClose: () => void }) {
  const f = BY_SLUG[slug];
  const e = useStore((s) => s.list[slug]);
  const mine = useStore((s) => s.me?.reviews?.[slug]);
  const me = useStore((s) => s.me);
  const stars = mine?.stars ?? e?.stars ?? 0;
  const text = (mine?.body ?? e?.note ?? "").trim();
  const name = (mine?.name || me?.name || me?.account?.name || "").trim();
  const verified = !!mine && mine.verified !== false;
  const photo = verified ? photoSrc(me?.photo?.rid, me?.photo?.v) : undefined;

  const choices = useMemo(() => sentences(text).map(trim), [text]);
  const [format, setFormat] = useState<Format>("story");
  const [line, setLine] = useState("");
  const [showName, setShowName] = useState(true);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  // a fresh pick each time it opens
  useEffect(() => { if (open) setLine(pickLine(text)); }, [open, text]);

  useEffect(() => {
    if (!open || !f) return;
    let live = true;
    setReady(false);
    const t = setTimeout(async () => {
      await Promise.all([document.fonts.load(`48px ${SERIF}`), document.fonts.load(`600 30px ${SANS}`), document.fonts.load(`400 30px ${SANS}`)]).catch(() => {});
      if (!live || !canvas.current) return;
      await drawCard(canvas.current, { f, stars, line: line.trim(), name: showName ? name : "", verified: showName && verified, photo: showName ? photo : undefined }, format);
      if (live) setReady(true);
    }, 120); // let typing settle before redrawing
    return () => { live = false; clearTimeout(t); };
  }, [open, f, stars, line, showName, name, verified, photo, format]);

  if (!f) return null;
  const fileName = `iffk-review-${slug}-${format}.png`;
  const blob = () => new Promise<Blob | null>((ok) => canvas.current ? canvas.current.toBlob(ok, "image/png") : ok(null));
  const caption = `My review of ${f.t} at IFFK 2026${stars ? `: ${fmtStars(stars)}/5` : ""}. Plan your festival at https://iffk.app`;

  const download = async () => {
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
    const file = new File([b], fileName, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: caption });
        track("share", slug, "review-card");
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") download();
      }
    } else {
      await download();
      toast("Image saved. Post it from your gallery to Instagram, Facebook or anywhere else.");
    }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast("Review copied"); }
    catch { toast("Couldn’t copy. Press and hold the text to copy it."); }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Share your review">
      <div className="sharecard">
        <div className={`sharecard-preview ${format}`}>
          <canvas ref={canvas} aria-label={`Preview of your review of ${f.t} as a picture`} />
        </div>
        <div className="seg" role="group" aria-label="Shape">
          <button aria-pressed={format === "story"} onClick={() => setFormat("story")}>Story</button>
          <button aria-pressed={format === "post"} onClick={() => setFormat("post")}>Post</button>
        </div>
        {text ? (
          <>
            <label htmlFor="share-line" className="sharecard-label">Line from your review</label>
            <textarea id="share-line" className="sharecard-line" value={line} maxLength={MAX_LINE} rows={3} onChange={(ev) => setLine(ev.target.value)} placeholder="Leave empty to show just your stars" />
            {choices.length > 1 && (
              <div className="sharecard-choices" role="group" aria-label="Pick another line">
                {choices.map((c, i) => <button key={i} className={`chip press${c === line ? " on" : ""}`} onClick={() => setLine(c)}>{c.length > 46 ? c.slice(0, 44).trimEnd() + "…" : c}</button>)}
              </div>
            )}
          </>
        ) : <p className="note">Add a few words to your review to put a line from it on the picture.</p>}
        {name && (
          <label className="sharecard-toggle">
            <input type="checkbox" checked={showName} onChange={(ev) => setShowName(ev.target.checked)} /> Show my name
          </label>
        )}
        <button className="btn primary block press" onClick={share} disabled={!ready}>Share</button>
        <div className="sharecard-more">
          <button className="btn quiet press" onClick={download} disabled={!ready}>Save image</button>
          {text && <button className="btn quiet press" onClick={copy}>Copy review text</button>}
        </div>
        <p className="note">Made on your phone. Share opens your phone’s list of apps: Instagram, Facebook, WhatsApp and others.</p>
      </div>
    </Sheet>
  );
}

/* ---------- drawing ---------- */

const imgs = new Map<string, Promise<HTMLImageElement | null>>();
function loadImg(src?: string | null) {
  if (!src || !src.startsWith("/")) return Promise.resolve(null); // same-site only, or the picture can't be saved
  if (!imgs.has(src)) imgs.set(src, new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }));
  return imgs.get(src)!;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number) {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { out.push(cur); cur = w; }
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

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? r * 0.46 : r;
    ctx.lineTo(cx + rad * Math.cos(a), cy + rad * Math.sin(a));
  }
  ctx.closePath();
}

/** Five stars with any fraction filled; returns the width used. */
function drawStars(ctx: CanvasRenderingContext2D, x: number, cy: number, r: number, value: number) {
  const gap = r * 0.5;
  for (let i = 0; i < 5; i++) {
    const cx = x + r + i * (2 * r + gap);
    starPath(ctx, cx, cy, r); ctx.fillStyle = C.empty; ctx.fill();
    const fill = Math.max(0, Math.min(1, value - i));
    if (fill > 0) {
      ctx.save(); ctx.beginPath(); ctx.rect(cx - r, cy - r, 2 * r * fill, 2 * r); ctx.clip();
      starPath(ctx, cx, cy, r); ctx.fillStyle = C.gold; ctx.fill(); ctx.restore();
    }
  }
  return 10 * r + 4 * gap;
}

function drawTick(ctx: CanvasRenderingContext2D, x: number, cy: number, s: number) {
  const g = ctx.createLinearGradient(x, cy - s / 2, x + s, cy + s / 2);
  g.addColorStop(0, "#4cb7ff"); g.addColorStop(1, "#1773e6");
  ctx.beginPath(); ctx.arc(x + s / 2, cy, s / 2, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + s * 0.28, cy + s * 0.01); ctx.lineTo(x + s * 0.44, cy + s * 0.17); ctx.lineTo(x + s * 0.73, cy - s * 0.16);
  ctx.strokeStyle = "#fff"; ctx.lineWidth = s * 0.11; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
}

/** A soft, darkened wash of the poster across the whole card: drawn tiny and stretched, which blurs it the same in every browser. */
function backdrop(ctx: CanvasRenderingContext2D, im: HTMLImageElement | null, W: number, H: number, tint?: string | null) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  if (im) {
    const tiny = document.createElement("canvas");
    tiny.width = 18; tiny.height = Math.round(18 * H / W);
    const t = tiny.getContext("2d")!;
    const s = Math.max(tiny.width / im.width, tiny.height / im.height);
    t.drawImage(im, (tiny.width - im.width * s) / 2, (tiny.height - im.height * s) / 2, im.width * s, im.height * s);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.globalAlpha = 0.55; ctx.drawImage(tiny, 0, 0, W, H); ctx.globalAlpha = 1;
  } else if (tint) {
    ctx.globalAlpha = 0.35; ctx.fillStyle = tint; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "rgba(15,43,45,0.55)"); g.addColorStop(0.55, "rgba(15,43,45,0.78)"); g.addColorStop(1, "rgba(15,43,45,0.97)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

/** The poster at its own shape inside a box, with a soft shadow; returns where it went. */
function poster(ctx: CanvasRenderingContext2D, im: HTMLImageElement | null, f: IndexFilm, x: number, y: number, maxW: number, maxH: number, align: "center" | "left") {
  const ratio = im ? im.height / im.width : 1.5;
  let w = maxW, h = w * ratio;
  if (h > maxH) { h = maxH; w = h / ratio; }
  const px = align === "center" ? x + (maxW - w) / 2 : x;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
  rr(ctx, px, y, w, h, 14); ctx.fillStyle = f.pc || "#173c3e"; ctx.fill();
  ctx.restore();
  ctx.save(); rr(ctx, px, y, w, h, 14); ctx.clip();
  if (im) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(im, px, y, w, h); }
  else {
    ctx.fillStyle = C.cream; ctx.font = `${Math.round(w / 9)}px ${SERIF}`; ctx.textAlign = "center";
    wrap(ctx, f.t, w - 60, 4).forEach((l, i) => ctx.fillText(l, px + w / 2, y + h * 0.42 + i * (w / 7.5)));
    ctx.textAlign = "left";
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(239,230,207,0.16)"; ctx.lineWidth = 1.5; rr(ctx, px, y, w, h, 14); ctx.stroke();
  return { x: px, y, w, h };
}

type Card = { f: IndexFilm; stars: number; line: string; name: string; verified: boolean; photo?: string };
const filmMeta = (f: IndexFilm) => [f.d[0], f.c[0], f.y].filter(Boolean).join("  ·  ");

async function drawCard(cv: HTMLCanvasElement, c: Card, format: Format) {
  const [W, H] = SIZE[format];
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  const [im, face, icon] = await Promise.all([loadImg(c.f.p2 ?? c.f.p), loadImg(c.photo), loadImg("/icons/icon-192.png")]);
  backdrop(ctx, im, W, H, c.f.pc);
  if (format === "story") await story(ctx, c, im, face, icon, W, H);
  else await post(ctx, c, im, face, icon, W, H);
}

/** "— Name ✓" with the photo, if any. Returns the width. */
function byline(ctx: CanvasRenderingContext2D, c: Card, face: HTMLImageElement | null, x: number, cy: number, size: number, measureOnly = false) {
  if (!c.name) return 0;
  const ph = face ? size * 1.9 : 0, gap = size * 0.45;
  ctx.font = `600 ${size}px ${SANS}`;
  const nameW = ctx.measureText(c.name).width;
  const tickW = c.verified ? size * 1.05 + gap * 0.7 : 0;
  const total = (ph ? ph + gap : 0) + nameW + tickW;
  if (measureOnly) return total;
  let cx = x;
  if (face) {
    ctx.save(); ctx.beginPath(); ctx.arc(cx + ph / 2, cy, ph / 2, 0, Math.PI * 2); ctx.clip();
    const s = Math.max(ph / face.width, ph / face.height);
    ctx.drawImage(face, cx + ph / 2 - face.width * s / 2, cy - face.height * s / 2, face.width * s, face.height * s); ctx.restore();
    cx += ph + gap;
  }
  ctx.fillStyle = C.cream; ctx.fillText(c.name, cx, cy + size * 0.36);
  if (c.verified) drawTick(ctx, cx + nameW + gap * 0.7, cy, size * 1.05);
  return total;
}

function footer(ctx: CanvasRenderingContext2D, icon: HTMLImageElement | null, x: number, y: number, s: number, center: boolean, W: number) {
  ctx.font = `${s * 0.62}px ${SERIF}`;
  const t1 = "IFFK Planner";
  const w1 = ctx.measureText(t1).width;
  ctx.font = `600 ${s * 0.5}px ${SANS}`;
  const t2 = "iffk.app", w2 = ctx.measureText(t2).width;
  const total = s + s * 0.35 + w1 + s * 0.4 + w2;
  const sx = center ? (W - total) / 2 : x;
  if (icon) { ctx.save(); rr(ctx, sx, y, s, s, s * 0.22); ctx.clip(); ctx.drawImage(icon, sx, y, s, s); ctx.restore(); }
  ctx.fillStyle = C.cream; ctx.font = `${s * 0.62}px ${SERIF}`; ctx.fillText(t1, sx + s * 1.35, y + s * 0.7);
  ctx.fillStyle = C.gold; ctx.font = `600 ${s * 0.5}px ${SANS}`; ctx.fillText(t2, sx + s * 1.35 + w1 + s * 0.4, y + s * 0.68);
}

/** 9:16 for stories and status: the poster big and centred, the review beneath it. */
async function story(ctx: CanvasRenderingContext2D, c: Card, im: HTMLImageElement | null, face: HTMLImageElement | null, icon: HTMLImageElement | null, W: number, H: number) {
  const M = 90;
  ctx.fillStyle = C.gold; ctx.font = `600 30px ${SANS}`; ctx.textAlign = "center";
  ctx.fillText("My review  ·  IFFK 2026", W / 2, 128);
  ctx.textAlign = "left";
  const hasLine = !!c.line;
  const box = poster(ctx, im, c.f, M, 176, W - 2 * M, hasLine ? 1010 : 1150, "center");

  // what goes under the poster, measured first so it sits centred in the space left
  ctx.font = `46px ${SERIF}`;
  const q = hasLine ? wrap(ctx, `“${c.line}”`, W - 2 * M, 5) : [];
  const starsR = hasLine ? 30 : 40;
  const parts = [starsR * 2 + 14, q.length ? 20 + q.length * 62 : 0, c.name ? 74 : 0, 52];
  const need = parts.reduce((a, b) => a + b, 0);
  const footTop = H - 150;
  let y = box.y + box.h + Math.max(40, (footTop - (box.y + box.h) - need) / 2);

  if (c.stars > 0) {
    const sw = 10 * starsR + 4 * starsR * 0.5;
    drawStars(ctx, (W - sw) / 2, y + starsR, starsR, c.stars);
  }
  y += starsR * 2 + 14;
  if (q.length) {
    y += 20;
    ctx.fillStyle = C.cream; ctx.font = `46px ${SERIF}`; ctx.textAlign = "center";
    for (const l of q) { y += 62; ctx.fillText(l, W / 2, y - 12); }
    ctx.textAlign = "left";
  }
  if (c.name) {
    y += 74;
    const bw = byline(ctx, c, face, 0, 0, 32, true);
    byline(ctx, c, face, (W - bw) / 2, y - 26, 32);
  }
  y += 52;
  ctx.fillStyle = C.dim; ctx.font = `400 28px ${SANS}`; ctx.textAlign = "center";
  ctx.fillText(wrap(ctx, `${c.f.t}  ·  ${filmMeta(c.f)}`, W - 2 * M, 1)[0], W / 2, y - 6);
  ctx.textAlign = "left";

  ctx.strokeStyle = "rgba(226,164,58,0.4)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(W / 2 - 160, footTop - 6); ctx.lineTo(W / 2 + 160, footTop - 6); ctx.stroke();
  footer(ctx, icon, 0, footTop + 30, 62, true, W);
}

/** 4:5 for feed posts: the poster on the left as tall as it fits, the film and your stars beside it, your line across the bottom. */
async function post(ctx: CanvasRenderingContext2D, c: Card, im: HTMLImageElement | null, face: HTMLImageElement | null, icon: HTMLImageElement | null, W: number, H: number) {
  const M = 70;
  const hasLine = !!c.line;
  const box = poster(ctx, im, c.f, M, M, 600, hasLine ? 830 : 1010, "left");
  const rx = box.x + box.w + 48, rw = W - M - rx;

  let y = M + 30;
  ctx.fillStyle = C.gold; ctx.font = `600 25px ${SANS}`;
  ctx.fillText("My review  ·  IFFK 2026", rx, y);
  y += 30;
  ctx.fillStyle = C.cream; ctx.font = `50px ${SERIF}`;
  for (const l of wrap(ctx, c.f.t, rw, 4)) { y += 60; ctx.fillText(l, rx, y); }
  ctx.fillStyle = C.dim; ctx.font = `400 25px ${SANS}`;
  for (const l of wrap(ctx, filmMeta(c.f), rw, 3)) { y += 36; ctx.fillText(l, rx, y); }
  if (c.stars > 0) {
    y += 46;
    const r = Math.min(30, rw / 12.5);
    drawStars(ctx, rx, y + r, r, c.stars);
    y += 2 * r;
  }
  if (c.name) {
    y += 62;
    ctx.save();
    // keep a long name inside the column
    let size = 30;
    while (size > 20 && byline(ctx, c, face, 0, 0, size, true) > rw) size -= 2;
    byline(ctx, c, face, rx, y - 10, size);
    ctx.restore();
  }

  const footTop = H - 120;
  if (hasLine) {
    const top = Math.max(box.y + box.h, y) + 56;
    ctx.font = `44px ${SERIF}`;
    const room = Math.max(1, Math.floor((footTop - 40 - top) / 58));
    const q = wrap(ctx, `“${c.line}”`, W - 2 * M, Math.min(4, room));
    ctx.fillStyle = C.cream;
    q.forEach((l, i) => ctx.fillText(l, M, top + 44 + i * 58));
  }
  ctx.strokeStyle = "rgba(226,164,58,0.4)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(M, footTop - 10); ctx.lineTo(W - M, footTop - 10); ctx.stroke();
  footer(ctx, icon, M, footTop + 22, 58, false, W);
}
