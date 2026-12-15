"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BY_SLUG } from "@/lib/data";
import { useStore } from "@/lib/store";
import { fmtStars } from "@/lib/stars";
import { TAG_INFO } from "@/lib/tags";
import { track } from "@/lib/track";
import type { IndexFilm } from "@/lib/types";
import Link from "next/link";
import { photoSrc } from "./avatar";
import { Sheet, toast } from "./ui";

/**
 * Share a review as a picture: the film's poster as large as the shape allows, the stars, the reviewer's name and a line
 * (or all) of the review, drawn on the phone and handed to the share sheet (Instagram, Facebook, WhatsApp…).
 * Your own review, or anyone's public one. Nothing is uploaded.
 */

export type Format = "story" | "post";
export const SIZE: Record<Format, [number, number]> = { story: [1080, 1920], post: [1080, 1350] };
/** Drawn a third larger than Instagram's 1080 px, so it stays sharp after their resizing; saved as a high-quality JPEG */
export const SCALE = 4 / 3;
export const JPEG_Q = 0.92;
export const SERIF = '"Young Serif", Georgia, serif';
export const SANS = '"Familjen Grotesk Variable", "Familjen Grotesk", system-ui, sans-serif';
/** The most of a review that goes on a picture; longer ones end with "…" */
const MAX_QUOTE = 700;

/** Someone else's public review, as the film page has it */
export type SharedReview = { id?: string; name: string; stars: number; body: string; verified?: boolean; rid?: string; av?: string };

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
  if (all.length === 1) return cut(all[0]);
  let best = all[0], top = -Infinity;
  all.forEach((s, i) => {
    const n = s.length;
    let score = n < 25 ? -6 + n / 5 : n > 170 ? 6 - (n - 170) / 15 : 10 - Math.abs(n - 90) / 25;
    score += 2.5 * Math.min(2, (s.match(STRONG) ?? []).length);
    if (s.endsWith("!")) score += 0.6;
    score -= i * 0.35;
    if (score > top) { top = score; best = s; }
  });
  return cut(best);
}

/** Shortened at a word, with "…", when over the limit */
const cut = (s: string, max = MAX_QUOTE) => {
  if (s.length <= max) return s;
  const c = s.slice(0, max - 1);
  return c.slice(0, Math.max(c.lastIndexOf(" "), max * 0.6)).replace(/[,;:\s]+$/, "") + "…";
};

/* ---------- styles ---------- */

export type StyleKey = "classic" | "glass" | "paper" | "noir";
export const STYLES: { key: StyleKey; label: string }[] = [
  { key: "classic", label: "Classic" }, { key: "glass", label: "Glass" }, { key: "paper", label: "Paper" }, { key: "noir", label: "Noir" },
];
export type Look = {
  text: string; dim: string; faint: string; accent: string; star: string; starEmpty: string; rule: string;
  head: (px: number) => string; quote: (px: number) => string;
  bg: (ctx: CanvasRenderingContext2D, W: number, H: number, im: HTMLImageElement | null, tint?: string | null) => void;
  panel?: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void;
  posterR: number; posterEdge?: string;
};

/** a soft wash of an image: drawn tiny and stretched, which blurs it the same in every browser */
function wash(ctx: CanvasRenderingContext2D, im: HTMLImageElement, W: number, H: number, alpha: number) {
  const tiny = document.createElement("canvas");
  tiny.width = 20; tiny.height = Math.round(20 * H / W);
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
function vfade(ctx: CanvasRenderingContext2D, W: number, H: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  for (const [o, c] of stops) g.addColorStop(o, c);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

export const LOOKS: Record<StyleKey, Look> = {
  classic: {
    text: "#efe6cf", dim: "rgba(239,230,207,0.72)", faint: "rgba(239,230,207,0.45)", accent: "#e2a43a", star: "#e2a43a", starEmpty: "rgba(239,230,207,0.22)", rule: "rgba(226,164,58,0.4)",
    head: (px) => `${px}px ${SERIF}`, quote: (px) => `${px}px ${SERIF}`, posterR: 14,
    bg: (ctx, W, H, im, tint) => {
      ctx.fillStyle = "#0f2b2d"; ctx.fillRect(0, 0, W, H);
      if (im) wash(ctx, im, W, H, 0.55);
      else if (tint) { ctx.globalAlpha = 0.35; ctx.fillStyle = tint; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      vfade(ctx, W, H, [[0, "rgba(15,43,45,0.55)"], [0.55, "rgba(15,43,45,0.78)"], [1, "rgba(15,43,45,0.97)"]]);
    },
  },
  glass: {
    text: "#ffffff", dim: "rgba(255,255,255,0.8)", faint: "rgba(255,255,255,0.58)", accent: "#ffd58a", star: "#ffd58a", starEmpty: "rgba(255,255,255,0.28)", rule: "rgba(255,255,255,0.3)",
    head: (px) => `700 ${px}px ${SANS}`, quote: (px) => `500 ${px}px ${SANS}`, posterR: 22,
    bg: (ctx, W, H, im) => {
      ctx.fillStyle = "#13262b"; ctx.fillRect(0, 0, W, H);
      if (im) wash(ctx, im, W, H, 0.75);
      glow(ctx, W * 0.92, H * 0.06, W * 0.85, "rgba(226,164,58,0.65)");
      glow(ctx, W * 0.02, H * 0.85, W * 0.95, "rgba(24,150,140,0.7)");
      glow(ctx, W * 0.7, H * 0.6, W * 0.55, "rgba(194,65,47,0.45)");
      ctx.fillStyle = "rgba(8,16,22,0.32)"; ctx.fillRect(0, 0, W, H);
    },
    panel: (ctx, x, y, w, h) => {
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.3)"; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
      rr(ctx, x, y, w, h, 36); ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fill(); ctx.restore();
      ctx.save(); rr(ctx, x, y, w, h, 36); ctx.clip();
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, "rgba(255,255,255,0.18)"); g.addColorStop(0.4, "rgba(255,255,255,0.04)"); g.addColorStop(1, "rgba(255,255,255,0.02)");
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.restore();
      rr(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, 36); ctx.strokeStyle = "rgba(255,255,255,0.34)"; ctx.lineWidth = 1.5; ctx.stroke();
    },
  },
  paper: {
    text: "#0f2b2d", dim: "rgba(15,43,45,0.7)", faint: "rgba(15,43,45,0.5)", accent: "#b23a2a", star: "#c8891d", starEmpty: "rgba(15,43,45,0.15)", rule: "rgba(15,43,45,0.3)",
    head: (px) => `${px}px ${SERIF}`, quote: (px) => `${px}px ${SERIF}`, posterR: 4, posterEdge: "rgba(15,43,45,0.4)",
    bg: (ctx, W, H) => {
      ctx.fillStyle = "#f3ecdc"; ctx.fillRect(0, 0, W, H);
      const g = ctx.createRadialGradient(W / 2, H * 0.4, W * 0.2, W / 2, H * 0.4, W);
      g.addColorStop(0, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(120,96,60,0.10)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "#173c3e"; ctx.lineWidth = 3; ctx.strokeRect(34, 34, W - 68, H - 68);
      ctx.lineWidth = 1; ctx.strokeRect(44, 44, W - 88, H - 88);
    },
  },
  noir: {
    text: "#f6f3ea", dim: "rgba(246,243,234,0.7)", faint: "rgba(246,243,234,0.45)", accent: "#f2b544", star: "#f2b544", starEmpty: "rgba(246,243,234,0.2)", rule: "rgba(246,243,234,0.2)",
    head: (px) => `800 ${px}px ${SANS}`, quote: (px) => `600 ${px}px ${SANS}`, posterR: 4,
    bg: (ctx, W, H) => {
      ctx.fillStyle = "#0b0b0c"; ctx.fillRect(0, 0, W, H);
      glow(ctx, W * 0.2, -H * 0.04, W * 0.9, "rgba(242,181,68,0.14)");
      ctx.fillStyle = "#f2b544"; ctx.fillRect(0, 0, W, 10);
    },
  },
};

/* ---------- the sheet ---------- */

/**
 * With `review`, shares someone else's public review: their words stay theirs (pick among their sentences, or all of it)
 * and their name always shows. Without it, shares your own: edit the line freely, hide your name, copy the text.
 */
export function ShareReviewSheet({ slug, open, onClose, review }: { slug: string; open: boolean; onClose: () => void; review?: SharedReview }) {
  const f = BY_SLUG[slug];
  const e = useStore((s) => s.list[slug]);
  const mine = useStore((s) => s.me?.reviews?.[slug]);
  const me = useStore((s) => s.me);
  const own = !review;
  const stars = review ? review.stars : mine?.stars ?? e?.stars ?? 0;
  const text = (review ? review.body : mine?.body ?? e?.note ?? "").trim();
  const name = (review ? review.name : mine?.name || me?.name || me?.account?.name || "").trim();
  const verified = review ? !!review.verified : !!mine && mine.verified !== false;
  const photo = review ? photoSrc(review.rid, review.av) : verified ? photoSrc(me?.photo?.rid, me?.photo?.v) : undefined;

  const whole = useMemo(() => cut(clean(text)), [text]);
  const choices = useMemo(() => sentences(text).map((s) => cut(s)), [text]);
  const [format, setFormat] = useState<Format>("story");
  const [style, setStyle] = useState<StyleKey>("classic");
  const [line, setLine] = useState("");
  const [showName, setShowName] = useState(true);
  const [showPhoto, setShowPhoto] = useState(true);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  // a fresh pick each time it opens
  useEffect(() => { if (open) { setLine(pickLine(text)); setShowName(true); setShowPhoto(true); } }, [open, text]);

  const nameShown = !own || showName;
  useEffect(() => {
    if (!open || !f) return;
    let live = true;
    setReady(false);
    const t = setTimeout(async () => {
      await Promise.all([document.fonts.load(`48px ${SERIF}`), document.fonts.load(`600 30px ${SANS}`), document.fonts.load(`400 30px ${SANS}`), document.fonts.load(`800 30px ${SANS}`)]).catch(() => {});
      if (!live || !canvas.current) return;
      await drawCard(canvas.current, { f, stars, line: line.trim(), name: nameShown ? name : "", verified: nameShown && verified, photo: nameShown && (!own || showPhoto) ? photo : undefined, own }, format, style);
      if (live) setReady(true);
    }, 120); // let typing settle before redrawing
    return () => { live = false; clearTimeout(t); };
  }, [open, f, stars, line, nameShown, name, verified, photo, showPhoto, format, style, own]);

  // one "open" per time the sheet opens
  const logRef = useRef<(a: string) => void>(() => {});
  useEffect(() => { if (open) logRef.current("open"); }, [open]);
  if (!f) return null;
  const fileName = `iffk-review-${slug}-${format}.jpg`;
  const blob = () => new Promise<Blob | null>((ok) => canvas.current ? canvas.current.toBlob(ok, "image/jpeg", JPEG_Q) : ok(null));
  // the link goes to the review itself on the film page; a review that was never posted links to the film
  const rid = review ? review.id : mine?.id;
  const link = `https://iffk.app/film/${slug}/${rid ? `#review-${rid}` : ""}`;
  const rating = stars ? ` (${fmtStars(stars)}/5)` : "";
  const caption = rid
    ? `${own ? "My" : `${name}’s`} review of ${f.t} at IFFK 2026${rating}. Read the full review: ${link}`
    : `My take on ${f.t} at IFFK 2026${rating}. See the film: ${link}`;

  // review sharing for the insights page: who (own / someone else's), what was done, shape, style, photo, review id
  const log = (action: string) => track("rshare", slug, `${own ? "own" : "other"}:${action}:${format}:${style}:${photo && nameShown && (!own || showPhoto) ? "photo" : "nophoto"}`, rid && /^\d+$/.test(rid) ? Number(rid) : null);
  logRef.current = log;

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
      try {
        await navigator.share({ files: [file], text: caption });
        log("share");
        track("share", slug, own ? "review-card" : "review-card-other");
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") download("save-fallback"); else log("cancel");
      }
    } else {
      await download("save-fallback");
      toast("Image saved. Post it from your gallery to Instagram, Facebook or anywhere else.");
    }
  };
  const copy = async (what: string, done: string) => {
    try { await navigator.clipboard.writeText(what); toast(done); }
    catch { toast("Couldn’t copy. Try again."); }
  };
  const chip = (label: string, value: string, key: string | number) => (
    <button key={key} className={`chip press${value === line ? " on" : ""}`} onClick={() => setLine(value)}>{label.length > 46 ? label.slice(0, 44).trimEnd() + "…" : label}</button>
  );

  return (
    <Sheet open={open} onClose={onClose} title={own ? "Share your review" : `Share ${name.split(/\s+/)[0]}’s review`}>
      <div className="sharecard">
        <div className={`sharecard-preview ${format}`}>
          <canvas ref={canvas} aria-label={`Preview of the review of ${f.t} as a picture`} />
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
        {text ? (
          <>
            {own ? (
              <>
                <label htmlFor="share-line" className="sharecard-label">Words on the picture</label>
                <textarea id="share-line" className="sharecard-line" value={line} maxLength={MAX_QUOTE} rows={3} onChange={(ev) => setLine(ev.target.value)} placeholder="Leave empty to show just your stars" />
              </>
            ) : <span className="sharecard-label">Words on the picture</span>}
            {(choices.length > 1 || whole !== line) && (
              <div className="sharecard-choices" role="group" aria-label="Pick the words">
                {choices.length > 1 && chip("Whole review", whole, "all")}
                {choices.map((c, i) => chip(c, c, i))}
              </div>
            )}
          </>
        ) : own ? <p className="note">Add a few words to your review to put them on the picture.</p> : null}
        {own && name && (
          <div className="sharecard-toggles">
            <label className="sharecard-toggle">
              <input type="checkbox" checked={showName} onChange={(ev) => setShowName(ev.target.checked)} /> Show my name
            </label>
            {photo && (
              <label className="sharecard-toggle">
                <input type="checkbox" checked={showName && showPhoto} disabled={!showName} onChange={(ev) => setShowPhoto(ev.target.checked)} /> Show my photo
              </label>
            )}
          </div>
        )}
        {own && name && !photo && me?.account && <p className="note">Add a profile photo in <Link href="/profile/" onClick={onClose}>Profile</Link> to show it next to your name.</p>}
        <button className="btn primary block press" onClick={share} disabled={!ready}>Share</button>
        <div className="sharecard-more">
          <button className="btn quiet press" onClick={() => download()} disabled={!ready}>Save image</button>
          <button className="btn quiet press" onClick={() => { log("link"); copy(link, "Link copied"); }}>Copy link</button>
          {own && text && <button className="btn quiet press" onClick={() => { log("text"); copy(text, "Review copied"); }}>Copy text</button>}
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- drawing ---------- */

const imgs = new Map<string, Promise<HTMLImageElement | null>>();
export function loadImg(src?: string | null) {
  if (!src || !src.startsWith("/")) return Promise.resolve(null); // same-site only, or the picture can't be saved
  if (!imgs.has(src)) imgs.set(src, new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }));
  return imgs.get(src)!;
}

export function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = Infinity) {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    let cur = "";
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { out.push(cur); cur = w; }
    }
    if (cur) out.push(cur);
  }
  if (out.length > maxLines) {
    const kept = out.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (ctx.measureText(last + "…").width > maxW && last.length > 1) last = last.slice(0, -1);
    kept[maxLines - 1] = last.replace(/[\s,;:]+$/, "") + "…";
    return kept;
  }
  return out;
}

/**
 * The quote at the largest size that fits the box, from `max` down to `min` (the reading floor); if even the floor
 * is too big, it is cut with "…" at the floor size.
 */
export function fitQuote(ctx: CanvasRenderingContext2D, L: Look, text: string, w: number, h: number, max: number, min: number) {
  for (let size = max; size >= min; size -= 2) {
    ctx.font = L.quote(size);
    const lh = Math.round(size * 1.36);
    const lines = wrap(ctx, text, w);
    if (lines.length * lh <= h) return { size, lh, lines };
  }
  ctx.font = L.quote(min);
  const lh = Math.round(min * 1.36);
  return { size: min, lh, lines: wrap(ctx, text, w, Math.max(1, Math.floor(h / lh))) };
}

export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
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
export function drawStars(ctx: CanvasRenderingContext2D, L: Look, x: number, cy: number, r: number, value: number) {
  const gap = r * 0.5;
  for (let i = 0; i < 5; i++) {
    const cx = x + r + i * (2 * r + gap);
    starPath(ctx, cx, cy, r); ctx.fillStyle = L.starEmpty; ctx.fill();
    const fill = Math.max(0, Math.min(1, value - i));
    if (fill > 0) {
      ctx.save(); ctx.beginPath(); ctx.rect(cx - r, cy - r, 2 * r * fill, 2 * r); ctx.clip();
      starPath(ctx, cx, cy, r); ctx.fillStyle = L.star; ctx.fill(); ctx.restore();
    }
  }
  return 10 * r + 4 * gap;
}
export const starsWidth = (r: number) => 12 * r;

export function drawTick(ctx: CanvasRenderingContext2D, x: number, cy: number, s: number) {
  const g = ctx.createLinearGradient(x, cy - s / 2, x + s, cy + s / 2);
  g.addColorStop(0, "#4cb7ff"); g.addColorStop(1, "#1773e6");
  ctx.beginPath(); ctx.arc(x + s / 2, cy, s / 2, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + s * 0.28, cy + s * 0.01); ctx.lineTo(x + s * 0.44, cy + s * 0.17); ctx.lineTo(x + s * 0.73, cy - s * 0.16);
  ctx.strokeStyle = "#fff"; ctx.lineWidth = s * 0.11; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
}

/** The poster at its own shape inside a box, with a soft shadow; returns where it went. */
export function poster(ctx: CanvasRenderingContext2D, L: Look, im: HTMLImageElement | null, f: IndexFilm, x: number, y: number, maxW: number, maxH: number, align: "center" | "left") {
  const ratio = im ? im.height / im.width : 1.5;
  let w = maxW, h = w * ratio;
  if (h > maxH) { h = maxH; w = h / ratio; }
  const px = align === "center" ? x + (maxW - w) / 2 : x;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18;
  rr(ctx, px, y, w, h, L.posterR); ctx.fillStyle = f.pc || "#173c3e"; ctx.fill();
  ctx.restore();
  ctx.save(); rr(ctx, px, y, w, h, L.posterR); ctx.clip();
  if (im) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(im, px, y, w, h); }
  else {
    ctx.fillStyle = "#efe6cf"; ctx.font = `${Math.round(w / 9)}px ${SERIF}`; ctx.textAlign = "center";
    wrap(ctx, f.t, w - 60, 4).forEach((l, i) => ctx.fillText(l, px + w / 2, y + h * 0.42 + i * (w / 7.5)));
    ctx.textAlign = "left";
  }
  ctx.restore();
  rr(ctx, px, y, w, h, L.posterR); ctx.strokeStyle = L.posterEdge ?? "rgba(255,255,255,0.16)"; ctx.lineWidth = 1.5; ctx.stroke();
  return { x: px, y, w, h };
}

export type Card = { f: IndexFilm; stars: number; line: string; name: string; verified: boolean; photo?: string; own: boolean };
const filmMeta = (f: IndexFilm) => [f.d[0], f.c[0], f.y].filter(Boolean).join("  ·  ");

async function drawCard(cv: HTMLCanvasElement, c: Card, format: Format, style: StyleKey) {
  const [W, H] = SIZE[format];
  const L = LOOKS[style];
  cv.width = Math.round(W * SCALE); cv.height = Math.round(H * SCALE);
  const ctx = cv.getContext("2d")!;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0); // everything below is laid out on the 1080-wide grid
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  const [im, face, icon] = await Promise.all([loadImg(c.f.p2 ?? c.f.p), loadImg(c.photo), loadImg("/icons/icon-192.png")]);
  L.bg(ctx, W, H, im, c.f.pc);
  if (format === "story") story(ctx, L, c, im, face, icon, W, H);
  else post(ctx, L, c, im, face, icon, W, H);
}

/** "Name ✓" with the photo, if any. Returns the width. */
export function byline(ctx: CanvasRenderingContext2D, L: Look, c: Card, face: HTMLImageElement | null, x: number, cy: number, size: number, measureOnly = false) {
  if (!c.name) return 0;
  const ph = face ? size * 2.5 : 0, gap = size * 0.5;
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
    ctx.beginPath(); ctx.arc(cx + ph / 2, cy, ph / 2 - 1, 0, Math.PI * 2); ctx.strokeStyle = L.rule; ctx.lineWidth = 2; ctx.stroke();
    cx += ph + gap;
  }
  ctx.fillStyle = L.text; ctx.fillText(c.name, cx, cy + size * 0.36);
  if (c.verified) drawTick(ctx, cx + nameW + gap * 0.7, cy, size * 1.05);
  return total;
}

export function footer(ctx: CanvasRenderingContext2D, L: Look, icon: HTMLImageElement | null, x: number, y: number, s: number, center: boolean, W: number) {
  ctx.font = L.head(s * 0.62);
  const t1 = "IFFK Planner", w1 = ctx.measureText(t1).width;
  ctx.font = `600 ${s * 0.5}px ${SANS}`;
  const t2 = "iffk.app", w2 = ctx.measureText(t2).width;
  const total = s + s * 0.35 + w1 + s * 0.4 + w2;
  const sx = center ? (W - total) / 2 : x;
  if (icon) { ctx.save(); rr(ctx, sx, y, s, s, s * 0.22); ctx.clip(); ctx.drawImage(icon, sx, y, s, s); ctx.restore(); }
  ctx.fillStyle = L.text; ctx.font = L.head(s * 0.62); ctx.fillText(t1, sx + s * 1.35, y + s * 0.7);
  ctx.fillStyle = L.accent; ctx.font = `600 ${s * 0.5}px ${SANS}`; ctx.fillText(t2, sx + s * 1.35 + w1 + s * 0.4, y + s * 0.68);
}

const eyebrow = (c: Card) => (c.own ? "My review  ·  IFFK 2026" : "Delegate review  ·  IFFK 2026");

/** 9:16 for stories and status: the poster big and centred, the review beneath it; the longer the words, the smaller the poster. */
function story(ctx: CanvasRenderingContext2D, L: Look, c: Card, im: HTMLImageElement | null, face: HTMLImageElement | null, icon: HTMLImageElement | null, W: number, H: number) {
  const M = 90, top = 176, footTop = H - 150;
  ctx.fillStyle = L.accent; ctx.font = `600 30px ${SANS}`; ctx.textAlign = "center";
  ctx.fillText(eyebrow(c), W / 2, 128);
  ctx.textAlign = "left";

  const starsR = c.line ? 30 : 40;
  const nameH = c.name ? (c.photo ? 108 : 80) : 0;
  // the film's title, large, right under the poster, with director, country and year beneath
  let tSize = 66;
  ctx.font = L.head(tSize);
  let tLines = wrap(ctx, c.f.t, W - 2 * M);
  if (tLines.length > 1) { tSize = 56; ctx.font = L.head(tSize); tLines = wrap(ctx, c.f.t, W - 2 * M, 2); }
  const tLh = Math.round(tSize * 1.12);
  const titleH = tLines.length * tLh + 50 + 30; // title, meta line, gap before the stars
  const fixed = (c.stars ? starsR * 2 + 34 : 0) + nameH + titleH + 60 + (L.panel ? 34 : 0); // stars, name, title, breathing room
  const qw = W - 2 * M - (L.panel ? 60 : 0);
  // the quote gets the room it needs, between a big poster (1150 tall) and a modest one (560)
  let q = { size: 0, lh: 0, lines: [] as string[] };
  let posterH = c.line ? 1010 : 1150;
  if (c.line) {
    const quoted = `“${c.line}”`;
    const most = footTop - top - fixed - 480 - 40; // the poster stays at least 480 tall
    q = fitQuote(ctx, L, quoted, qw, most, 50, 34);
    posterH = Math.min(1010, footTop - top - fixed - q.lines.length * q.lh - 40);
  }
  const box = poster(ctx, L, im, c.f, M, top, W - 2 * M, posterH, "center");

  const need = titleH + (c.stars ? starsR * 2 + 34 : 0) + q.lines.length * q.lh + nameH;
  const room = footTop - 20 - (box.y + box.h);
  let y = box.y + box.h + Math.max(L.panel ? 70 : 36, (room - need) / 2);
  if (L.panel) L.panel(ctx, M - 10, y - 28, W - 2 * M + 20, Math.min(need + 46, footTop - 10 - (y - 28)));

  ctx.textAlign = "center"; ctx.fillStyle = L.text; ctx.font = L.head(tSize);
  for (const l of tLines) { y += tLh; ctx.fillText(l, W / 2, y - tLh * 0.2); }
  ctx.fillStyle = L.dim; ctx.font = `400 28px ${SANS}`;
  y += 50; ctx.fillText(wrap(ctx, filmMeta(c.f), W - 2 * M, 1)[0], W / 2, y - 12);
  y += 30; ctx.textAlign = "left";
  if (c.stars > 0) { drawStars(ctx, L, (W - starsWidth(starsR) + starsR * 2) / 2 - starsR, y + starsR, starsR, c.stars); y += starsR * 2 + 34; }
  if (q.lines.length) {
    ctx.fillStyle = L.text; ctx.font = L.quote(q.size); ctx.textAlign = "center";
    for (const l of q.lines) { y += q.lh; ctx.fillText(l, W / 2, y - q.lh * 0.28); }
    ctx.textAlign = "left";
  }
  if (c.name) {
    y += nameH;
    const bw = byline(ctx, L, c, face, 0, 0, 32, true);
    byline(ctx, L, c, face, (W - bw) / 2, y - (c.photo ? 40 : 30), 32);
  }

  ctx.strokeStyle = L.rule; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(W / 2 - 160, footTop - 6); ctx.lineTo(W / 2 + 160, footTop - 6); ctx.stroke();
  footer(ctx, L, icon, 0, footTop + 30, 62, true, W);
}

/**
 * 4:5 for feed posts: the poster with the film, stars and name beside it, the words across the full width below.
 * The poster and the type share the height: short words get a big poster and big type, long ones a smaller poster
 * and type that steps down to a size still easy to read, so the card is filled either way.
 */
function post(ctx: CanvasRenderingContext2D, L: Look, c: Card, im: HTMLImageElement | null, face: HTMLImageElement | null, icon: HTMLImageElement | null, W: number, H: number) {
  const M = 70, footTop = H - 124, gap = 44, top = M, avail = footTop - 44 - top;
  const quoted = c.line ? `“${c.line}”` : "";
  const pad = L.panel ? 36 : 0;
  const ratio = im ? im.height / im.width : 1.5;
  const qw = W - 2 * M - pad * 2;
  const colMin = 340, maxPW = W - 2 * M - gap - colMin;
  const posterSize = (h: number) => { const w = Math.min(maxPW, h / ratio); return { w, h: w * ratio }; };

  // the film's details beside the poster: eyebrow, title, meta, stars, name
  const details = (x: number, w: number, draw: boolean, y0 = 0) => {
    let y = y0;
    const put = (dy: number, fn: (yy: number) => void) => { y += dy; if (draw) fn(y); };
    put(26, (yy) => { ctx.fillStyle = L.accent; ctx.font = `600 26px ${SANS}`; ctx.fillText(eyebrow(c), x, yy); });
    ctx.font = L.head(52);
    wrap(ctx, c.f.t, w, 3).forEach((l, i) => put(i ? 60 : 72, (yy) => { ctx.fillStyle = L.text; ctx.font = L.head(52); ctx.fillText(l, x, yy); }));
    ctx.font = `400 26px ${SANS}`;
    wrap(ctx, filmMeta(c.f), w, 3).forEach((l, i) => put(i ? 34 : 44, (yy) => { ctx.fillStyle = L.dim; ctx.font = `400 26px ${SANS}`; ctx.fillText(l, x, yy); }));
    if (c.stars > 0) { const r = Math.min(28, w / 12.5); put(34 + 2 * r, (yy) => drawStars(ctx, L, x, yy - r, r, c.stars)); }
    if (c.name) {
      let size = 30;
      while (size > 20 && byline(ctx, L, c, face, 0, 0, size, true) > w) size -= 2;
      put(c.photo ? 96 : 72, (yy) => byline(ctx, L, c, face, x, yy - (c.photo ? 26 : 12), size));
    }
    return y - y0;
  };

  // the largest type that still leaves a good poster; below 38 px the poster may shrink further
  let q = { size: 0, lh: 0, lines: [] as string[] }, P = Math.min(posterSize(avail).h, 860);
  if (quoted) {
    let found = false;
    for (let size = 54; size >= 32 && !found; size -= 2) {
      ctx.font = L.quote(size);
      const lh = Math.round(size * 1.36), lines = wrap(ctx, quoted, qw), qh = lines.length * lh + pad * 2;
      const room = avail - gap - qh;
      if (room >= (size >= 38 ? 620 : 430)) { q = { size, lh, lines }; P = Math.min(P, room); found = true; }
    }
    if (!found) { P = 430; q = fitQuote(ctx, L, quoted, qw, avail - gap - P - pad * 2, 32, 32); }
  }
  const ps = posterSize(P);
  const colX = M + ps.w + gap, colW = W - M - colX;
  const dh = details(colX, colW, false);
  const topH = Math.max(ps.h, dh);
  const qh = q.lines.length ? q.lines.length * q.lh + pad * 2 : 0;
  const total = topH + (qh ? gap + qh : 0);
  const y0 = top + Math.max(0, (avail - total) / 2);

  const box = poster(ctx, L, im, c.f, M, y0 + (topH - ps.h) / 2, ps.w, ps.h, "left");
  if (L.panel && !qh) L.panel(ctx, colX - 30, y0 + (topH - dh) / 2 - 30, colW + 30, dh + 60);
  details(colX, colW, true, y0 + (topH - dh) / 2);
  if (qh) {
    const qy = Math.max(box.y + box.h, y0 + topH) + gap;
    if (L.panel) L.panel(ctx, M, qy, W - 2 * M, qh);
    ctx.fillStyle = L.text; ctx.font = L.quote(q.size);
    q.lines.forEach((l, i) => ctx.fillText(l, M + pad, qy + pad + (i + 1) * q.lh - q.lh * 0.26));
  }

  ctx.strokeStyle = L.rule; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(M, footTop - 10); ctx.lineTo(W - M, footTop - 10); ctx.stroke();
  footer(ctx, L, icon, M, footTop + 22, 58, false, W);
}
