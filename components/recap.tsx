"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BY_SLUG, FILMS, SCHEDULED_SLUGS } from "@/lib/data";
import { FEST_DAYS, FEST_THEATRES, hoursLabel, summarise, useData, type Data, type Recap, type Seen } from "@/lib/recapdata";
export { hoursLabel, useRecap } from "@/lib/recapdata";
import { delegateRating, usePulse, type PulseData } from "@/lib/pulse";
import { VENUES, dayLabel, dayLong, isAfterMidnight, timeLabel, todayFestDay } from "@/lib/schedule";
import { fmtStars } from "@/lib/stars";
import { useStore } from "@/lib/store";
import { track } from "@/lib/track";
import type { IndexFilm, Screening } from "@/lib/types";
import { photoSrc } from "./avatar";
import {
  JPEG_Q, LOOKS, SANS, SCALE, SERIF, SIZE, STYLES, drawStars, fitQuote, footer, loadImg, poster, rr, starsWidth, wrap,
  type Format, type Look, type StyleKey,
} from "./sharereview";
import { Sheet, toast, useBackToClose } from "./ui";

/**
 * "Share your IFFK": pictures of your festival to post, one per swipe. Your festival so far, your ratings, one film
 * with your rating, your must-see list and your plan for the day. Each appears once you have what it needs; until
 * you've marked films as Seen, the festival picture shows as an example of what you'll get.
 * Everything is drawn on the phone from your own list; nothing is uploaded.
 */

type Key = "festival" | "numbers" | "films" | "ratings" | "film" | "shortlist" | "plan";
type Slide = { key: Key; label: string; example?: boolean };
const PREVIEW = 0.5; // previews are drawn at half the size of the shared picture
const HIDE_KEY = "iffk26.recap.hide";
const FRONT_KEY = "iffk26.recap.front"; // films picked to lead My festival's posters, in the order picked

export function RecapSheet({ open, onClose, start }: { open: boolean; onClose: () => void; start?: Key }) {
  const d = useData();
  const pulse = usePulse();
  const me = useStore((s) => s.me);
  const name = (me?.name || me?.account?.name || "").trim();
  const photo = me?.account ? photoSrc(me?.photo?.rid, me?.photo?.v) : undefined;
  const [format, setFormat] = useState<Format>("story");
  const [style, setStyle] = useState<StyleKey>("classic");
  const [showName, setShowName] = useState(true);
  const [film, setFilm] = useState<string | null>(null);
  // films left out of "Films I saw" (kept on this phone; a film you see later is in until you take it out)
  const [hidden, setHidden] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(HIDE_KEY) || "[]"); } catch { return []; } });
  const [choosing, setChoosing] = useState(false);
  const [front, setFront] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(FRONT_KEY) || "[]"); } catch { return []; } });
  const [preview, setPreview] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  useEffect(() => setChoosing(false), [active]); // each picture has its own chooser
  const [busy, setBusy] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const full = useRef<{ k: string; blob: Blob | null } | null>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);

  const hasSeen = d.recap.films.length > 0;
  const slides: Slide[] = [
    ...(hasSeen ? [{ key: "festival" as Key, label: "My festival" }] : []),
    ...(hasSeen ? [{ key: "numbers" as Key, label: "In numbers" }] : []),
    ...(hasSeen ? [{ key: "films" as Key, label: "Films I saw" }] : []),
    ...(d.rated.length >= 2 ? [{ key: "ratings" as Key, label: "My ratings" }] : []),
    ...(d.rated.length >= 1 ? [{ key: "film" as Key, label: "One film" }] : []),
    ...(d.plan ? [{ key: "plan" as Key, label: d.plan.day === todayFestDay() ? "My day" : "My next day" }] : []),
    ...(d.shortlist.length ? [{ key: "shortlist" as Key, label: "My list" }] : []),
    ...(!hasSeen ? [{ key: "festival" as Key, label: "Recap (example)", example: true }] : []),
  ];
  const cur = slides[Math.min(active, slides.length - 1)];
  const filmSlug = film && d.rated.some((x) => x.f.s === film) ? film : d.rated[0]?.f.s ?? null;

  const log = (action: string) => track("recap", null, `${action}:${format}:${style}:${cur?.key ?? "none"}${cur?.example ? "-example" : ""}`, d.recap.films.length);
  const logRef = useRef(log);
  logRef.current = log;
  useEffect(() => {
    if (!open) return;
    logRef.current("open");
    const i = start ? slides.findIndex((s) => s.key === start && !s.example) : -1;
    setActive(i > 0 ? i : 0);
    requestAnimationFrame(() => rail.current?.scrollTo({ left: (i > 0 ? i : 0) * (rail.current?.clientWidth ?? 0) }));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = d.seen.filter((x) => !hidden.includes(x.f.s));
  const toggleHidden = (slug: string) => {
    const next = hidden.includes(slug) ? hidden.filter((x) => x !== slug) : [...hidden, slug];
    if (d.seen.every((x) => next.includes(x.f.s))) { toast("Keep at least one film"); return; }
    setHidden(next);
    try { localStorage.setItem(HIDE_KEY, JSON.stringify(next)); } catch {}
  };
  const toggleFront = (slug: string) => {
    const next = front.includes(slug) ? front.filter((x) => x !== slug) : [...front, slug];
    setFront(next);
    try { localStorage.setItem(FRONT_KEY, JSON.stringify(next)); } catch {}
  };
  const spec = (s: Slide) => ({ key: s.key, example: !!s.example, d, film: filmSlug, name: showName ? name : "", photo: showName ? photo : undefined, pulse, seen: shown, front });
  // previews: every slide, redrawn when the shape, style or choices change
  const sig = `${format}|${style}|${showName}|${filmSlug}|${hidden.join()}|${front.join()}|${slides.map((s) => s.key + (s.example ? "x" : "")).join()}|${d.recap.films.length}|${d.rated.length}|${d.shortlist.length}|${!!pulse}`;
  useEffect(() => {
    if (!open) return;
    let live = true;
    (async () => {
      await Promise.all([document.fonts.load(`48px ${SERIF}`), document.fonts.load(`600 30px ${SANS}`), document.fonts.load(`800 30px ${SANS}`)]).catch(() => {});
      for (let i = 0; i < slides.length && live; i++) {
        const cv = canvases.current[i];
        if (cv) await draw(cv, spec(slides[i]), format, style, PREVIEW);
      }
    })();
    return () => { live = false; };
  }, [open, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  // the full-size picture of the slide in view, made in the background once you stop on it, so Share is instant
  useEffect(() => {
    if (!open || !cur || cur.example) return;
    let live = true;
    const k = `${sig}|${active}`;
    const t = setTimeout(async () => {
      const cv = document.createElement("canvas");
      await draw(cv, spec(cur), format, style, SCALE);
      if (!live) return;
      const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/jpeg", JPEG_Q));
      if (live) full.current = { k, blob: b };
    }, 700);
    return () => { live = false; clearTimeout(t); };
  }, [open, sig, active]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = rail.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
    if (i !== active) setActive(i);
  };
  const go = (i: number) => { setActive(i); rail.current?.scrollTo({ left: i * (rail.current?.clientWidth ?? 0), behavior: "smooth" }); };

  const n = d.recap.films.length;
  const caption = !cur ? "" : cur.key === "festival"
    ? `My IFFK 2026: ${n} ${n === 1 ? "film" : "films"}, ${hoursLabel(d.recap.minutes).replace("h", " hours").replace("m", " minutes")} of cinema from ${d.recap.countries} ${d.recap.countries === 1 ? "country" : "countries"}. Plan yours at https://iffk.app`
    : cur.key === "numbers" ? numbersCaption(d.recap)
    : cur.key === "films" ? `${shown.length === n ? "The" : "Some of the"} ${shown.length === 1 ? "film" : `${shown.length} films`} I saw at IFFK 2026, with my ratings. Plan yours at https://iffk.app`
    : cur.key === "ratings" ? `My IFFK 2026 ratings so far. Plan yours at https://iffk.app`
    : cur.key === "film" && filmSlug ? `${BY_SLUG[filmSlug].t} at IFFK 2026: ${fmtStars(d.rated.find((x) => x.f.s === filmSlug)?.stars ?? 0)}/5 from me. https://iffk.app/film/${filmSlug}/`
    : cur.key === "plan" ? `My IFFK 2026 plan for ${d.plan ? dayLong(d.plan.day) : "the day"}. Plan yours at https://iffk.app`
    : `The films I don’t want to miss at IFFK 2026. Plan yours at https://iffk.app`;
  const fileName = `my-iffk-2026-${cur?.key ?? "post"}-${format}.jpg`;

  const render = async () => {
    const k = `${sig}|${active}`;
    if (full.current?.k === k && full.current.blob) return full.current.blob;
    const cv = document.createElement("canvas");
    await draw(cv, spec(cur!), format, style, SCALE);
    return new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/jpeg", JPEG_Q));
  };
  const download = async (how = "save") => {
    setBusy(true);
    const b = await render().finally(() => setBusy(false));
    if (!b) return;
    log(how);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = fileName; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Image saved");
  };
  const share = async () => {
    setBusy(true);
    const b = await render().finally(() => setBusy(false));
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

  const openPreview = async () => {
    setBusy(true);
    const b = await render().finally(() => setBusy(false));
    if (b) { setPreview(URL.createObjectURL(b)); log("preview"); }
  };
  const closePreview = () => setPreview((u) => { if (u) URL.revokeObjectURL(u); return null; });

  return (
    <Sheet open={open} onClose={onClose} title="Share your IFFK">
      {preview && <Preview src={preview} alt={`${cur?.label ?? "Picture"}, full size`} onClose={closePreview} onShare={() => { closePreview(); share(); }} />}
      <div className="sharecard">
        {!slides.length ? (
          <p className="note">Add films to your list, pick screenings, or mark films as Seen, and pictures of your festival to share appear here.</p>
        ) : (
          <>
            <div className="recap-tabs" role="tablist" aria-label="Pictures">
              {slides.map((s, i) => <button key={s.key + i} role="tab" aria-selected={i === active} className={`chip press${i === active ? " on" : ""}`} onClick={() => go(i)}>{s.label}</button>)}
            </div>
            <div className={`recap-rail ${format}`} ref={rail} onScroll={onScroll}>
              {slides.map((s, i) => (
                <div className="recap-slide" key={s.key + i}>
                  <canvas ref={(el) => { canvases.current[i] = el; }} aria-label={`Preview: ${s.label}`} onClick={() => !s.example && i === active && !busy && openPreview()} />
                </div>
              ))}
            </div>
            {slides.length > 1 && <div className="recap-dots" aria-hidden>{slides.map((s, i) => <i key={i} className={i === active ? "on" : ""} />)}</div>}
            {cur?.key === "festival" && !cur.example && d.recap.films.length > 1 && (
              <div className="recap-choose">
                <button className="linkbtn press" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
                  {choosing ? "Done choosing" : front.length ? `${front.length} picked to show first · Change` : "Choose the posters in front"}
                </button>
                {choosing && (
                  <>
                    <p className="note recap-choose-hint">Tap films in the order you want them. The first {format === "story" ? 9 : 6} posters show; the rest count as “more”.{front.length > 0 && <> <button className="linkbtn" onClick={() => { setFront([]); try { localStorage.removeItem(FRONT_KEY); } catch {} }}>Reset</button></>}</p>
                    <div className="recap-choose-list front" role="group" aria-label="Posters to show first">
                      {d.recap.films.map((f) => {
                        const at = front.indexOf(f.s);
                        return (
                          <button key={f.s} aria-pressed={at >= 0} className={`chip press${at >= 0 ? " on" : ""}`} onClick={() => toggleFront(f.s)}>
                            {at >= 0 && <b>{at + 1}</b>}{f.t}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
            {cur?.key === "films" && d.seen.length > 1 && (
              <div className="recap-choose">
                <button className="linkbtn press" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
                  {choosing ? "Done choosing" : shown.length < d.seen.length ? `Showing ${shown.length} of ${d.seen.length} films · Change` : "Choose films"}
                </button>
                {choosing && (
                  <div className="recap-choose-list" role="group" aria-label="Films in the picture">
                    {d.seen.map((x) => {
                      const on = !hidden.includes(x.f.s);
                      return (
                        <button key={x.f.s} role="checkbox" aria-checked={on} className={`chip press${on ? " on" : ""}`} onClick={() => toggleHidden(x.f.s)}>
                          {x.f.t}{x.stars > 0 && <> · ★{fmtStars(x.stars)}</>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {cur?.key === "film" && d.rated.length > 1 && (
              <div className="sharecard-choices" role="group" aria-label="Pick the film">
                {d.rated.map((x) => (
                  <button key={x.f.s} className={`chip press${x.f.s === filmSlug ? " on" : ""}`} onClick={() => setFilm(x.f.s)}>
                    {x.f.t.length > 26 ? x.f.t.slice(0, 24).trimEnd() + "…" : x.f.t} · ★{fmtStars(x.stars)}
                  </button>
                ))}
              </div>
            )}
            <div className="sharecard-opts">
              <div className="seg" role="group" aria-label="Shape">
                <button aria-pressed={format === "story"} onClick={() => setFormat("story")}>Story</button>
                <button aria-pressed={format === "post"} onClick={() => setFormat("post")}>Post</button>
              </div>
              <div className="seg" role="group" aria-label="Style">
                {STYLES.map((s) => <button key={s.key} aria-pressed={style === s.key} onClick={() => setStyle(s.key)}>{s.label}</button>)}
              </div>
            </div>
            {cur?.example ? (
              <div className="recap-locked">
                <b>Your festival recap, once you’ve seen a few films</b>
                <p>After a screening, tap <b>Seen</b> on the film (or rate it on Home), and this picture fills with your films, hours, countries and your top film.</p>
                <Link href="/list/?show=going" className="btn quiet block press" onClick={onClose}>Open My festival</Link>
              </div>
            ) : (
              <>
                {name && (
                  <label className="sharecard-toggle">
                    <input type="checkbox" checked={showName} onChange={(ev) => setShowName(ev.target.checked)} /> Show my name{photo ? " and photo" : ""}
                  </label>
                )}
                <button className="btn primary block press" onClick={share} disabled={busy}>{busy ? "Preparing…" : "Share"}</button>
                <div className="sharecard-more">
                  <button className="btn quiet press" onClick={openPreview} disabled={busy}>Preview</button>
                  <button className="btn quiet press" onClick={() => download()} disabled={busy}>Save image</button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** The picture at full size over everything, as it will look once shared; tap anywhere or press Escape to go back. */
function Preview({ src, alt, onClose, onShare }: { src: string; alt: string; onClose: () => void; onShare: () => void }) {
  useBackToClose(true, onClose);
  useEffect(() => {
    // Escape closes only the preview, not the sheet under it
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); } };
    document.addEventListener("keydown", k, true);
    return () => document.removeEventListener("keydown", k, true);
  }, [onClose]);
  return createPortal(
    <div className="imgpreview" role="dialog" aria-modal="true" aria-label={alt} onClick={onClose}>
      <img src={src} alt={alt} />
      <div className="imgpreview-bar" onClick={(e) => e.stopPropagation()}>
        <button className="btn quiet press" onClick={onClose}>Back</button>
        <button className="btn primary press" onClick={onShare}>Share</button>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- drawing ---------- */

/** Stars with the rating written after them ("4.5/5"), so it reads exactly; rateWidth is how wide the two are together. */
const rateFont = (r: number) => `700 ${Math.round(Math.max(17, r * 1.4))}px ${SANS}`;
const rateText = (v: number) => `${fmtStars(v)}/5`;
function rateWidth(ctx: CanvasRenderingContext2D, r: number, v: number) { ctx.font = rateFont(r); return starsWidth(r) + r * 0.6 + ctx.measureText(rateText(v)).width; }
function drawRate(ctx: CanvasRenderingContext2D, L: Look, x: number, cy: number, r: number, v: number) {
  drawStars(ctx, L, x, cy, r, v);
  const a = ctx.textAlign; ctx.textAlign = "left";
  ctx.fillStyle = L.text; ctx.font = rateFont(r); ctx.fillText(rateText(v), x + starsWidth(r) + r * 0.6, cy + r * 0.45);
  ctx.textAlign = a;
}

type Spec = { key: Key; example: boolean; d: Data; film: string | null; name: string; photo?: string; pulse: PulseData | null | undefined; seen: Seen[]; front: string[] };

async function draw(cv: HTMLCanvasElement, s: Spec, format: Format, style: StyleKey, scale: number) {
  const [W, H] = SIZE[format];
  const L = LOOKS[style];
  cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
  const ctx = cv.getContext("2d")!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  const story = format === "story";
  const [face, icon] = await Promise.all([loadImg(s.photo), loadImg("/icons/icon-192.png")]);
  const g: G = { ctx, L, W, H, story, M: story ? 80 : 70, footTop: H - (story ? 112 : 94), face, icon, name: s.name };
  if (s.key === "festival") await festival(g, s.example ? exampleRecap(s.pulse) : s.d.recap, s.example, s.example ? [] : s.front);
  else if (s.key === "numbers") await numbers(g, s.d.recap);
  else if (s.key === "films") await filmList(g, s.seen, s.d.seen.length);
  else if (s.key === "ratings") await ratings(g, s.d.rated);
  else if (s.key === "film") { const x = s.d.rated.find((r) => r.f.s === s.film) ?? s.d.rated[0]; if (x) await oneFilm(g, x, delegateRating(s.pulse?.by.get(x.f.s))); }
  else if (s.key === "shortlist") await shortlist(g, s.d.shortlist);
  else if (s.key === "plan" && s.d.plan) await plan(g, s.d.plan);
  ctx.strokeStyle = L.rule; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(W / 2 - 120, g.footTop - 4); ctx.lineTo(W / 2 + 120, g.footTop - 4); ctx.stroke();
  footer(ctx, L, icon, 0, g.footTop + (story ? 26 : 20), story ? 50 : 46, true, W); // smaller, but still the app's mark
}

type G = { ctx: CanvasRenderingContext2D; L: Look; W: number; H: number; story: boolean; M: number; footTop: number; face: HTMLImageElement | null; icon: HTMLImageElement | null; name: string };

/** A sample for people who haven't marked anything as Seen yet: the delegates' favourite films, clearly an example. */
function exampleRecap(p: PulseData | null | undefined): Recap {
  const pool = (p?.films.length ? [...p.films].sort((a, b) => b.shortlisted - a.shortlisted).map((x) => x.f) : FILMS.filter((f) => SCHEDULED_SLUGS.has(f.s) && f.p)).slice(0, 9);
  const seen = pool.map((f, i) => ({ f, stars: [5, 4.5, 4.5, 4, 4, 3.5, 3.5, 3, 3][i] ?? 3, note: i === 0 ? "The one I’ll be talking about all year." : "", added: i }));
  return summarise(seen);
}

/** "Name's …" heading with the photo above it; returns the y below it. */
function heading(g: G, title: string, sub: string, y: number) {
  const { ctx, L, W, M, story } = g;
  ctx.textAlign = "center";
  if (g.face && g.name) {
    const d = story ? 120 : 84;
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, y + d / 2, d / 2, 0, Math.PI * 2); ctx.clip();
    const s = Math.max(d / g.face.width, d / g.face.height);
    ctx.drawImage(g.face, W / 2 - g.face.width * s / 2, y + d / 2 - g.face.height * s / 2, g.face.width * s, g.face.height * s); ctx.restore();
    ctx.beginPath(); ctx.arc(W / 2, y + d / 2, d / 2 - 1, 0, Math.PI * 2); ctx.strokeStyle = L.rule; ctx.lineWidth = 2; ctx.stroke();
    y += d + (story ? 26 : 18);
  }
  ctx.fillStyle = L.accent; ctx.font = `600 ${story ? 28 : 24}px ${SANS}`;
  y += story ? 28 : 24; ctx.fillText(sub, W / 2, y);
  let hs = story ? 84 : 66;
  ctx.font = L.head(hs);
  while (ctx.measureText(title).width > W - 2 * M && hs > 44) { hs -= 4; ctx.font = L.head(hs); }
  y += Math.round(hs * 1.15); ctx.fillStyle = L.text; ctx.fillText(title, W / 2, y);
  ctx.textAlign = "left";
  return y;
}
const whose = (g: G, what: string) => { const first = g.name.split(/\s+/)[0]; return first ? `${first}’s ${what}` : `My ${what}`; };

/** Posters in a grid, each filling its cell (cropped, not squeezed); "+N" on the last when there are more. */
function grid(ctx: CanvasRenderingContext2D, L: Look, films: IndexFilm[], ims: (HTMLImageElement | null)[], more: number, x: number, y: number, w: number, h: number) {
  const k = films.length;
  const cols = k <= 1 ? 1 : k <= 4 ? 2 : 3;
  const rows = Math.ceil(k / cols);
  const gap = k <= 4 ? 22 : 16;
  let cw = (w - (cols - 1) * gap) / cols, ch = cw * 1.48;
  if (rows * ch + (rows - 1) * gap > h) { ch = (h - (rows - 1) * gap) / rows; cw = ch / 1.48; }
  const gw = cols * cw + (cols - 1) * gap, gh = rows * ch + (rows - 1) * gap;
  const x0 = x + (w - gw) / 2, y0 = y + (h - gh) / 2;
  films.forEach((f, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    const inRow = r === rows - 1 ? k - r * cols : cols;
    const rowX = x0 + (gw - (inRow * cw + (inRow - 1) * gap)) / 2;
    cover(ctx, L, f, ims[i], rowX + c * (cw + gap), y0 + r * (ch + gap), cw, ch, more > 0 && i === k - 1 ? more + 1 : 0);
  });
}

/** One poster filling a box, with "+N" over it if asked. */
function cover(ctx: CanvasRenderingContext2D, L: Look, f: IndexFilm, im: HTMLImageElement | null, px: number, py: number, cw: number, ch: number, plus = 0) {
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
    wrap(ctx, f.t, cw - 20, 4).forEach((l, j) => ctx.fillText(l, px + cw / 2, py + ch * 0.4 + j * (cw / 6.5)));
    ctx.textAlign = "left";
  }
  if (plus) {
    ctx.fillStyle = "rgba(10,20,22,0.66)"; ctx.fillRect(px, py, cw, ch);
    ctx.fillStyle = "#fff"; ctx.font = `${Math.round(cw / 4)}px ${SERIF}`; ctx.textAlign = "center";
    ctx.fillText(`+${plus}`, px + cw / 2, py + ch / 2 + cw / 12); ctx.textAlign = "left";
  }
  ctx.restore();
  rr(ctx, px, py, cw, ch, L.posterR); ctx.strokeStyle = L.posterEdge ?? "rgba(255,255,255,0.14)"; ctx.lineWidth = 1.5; ctx.stroke();
}

const imgs = (films: IndexFilm[]) => Promise.all(films.map((f) => loadImg(f.p2 ?? f.p)));

/** My festival: posters, four numbers, the top film. */
async function festival(g: G, r: Recap, example: boolean, front: string[] = []) {
  const { ctx, L, W, story, M, footTop } = g;
  const cap = story ? 9 : 6;
  // the films you picked lead, in the order you picked them; the rest follow, best rated first
  const order = [...front.map((s) => r.films.find((f) => f.s === s)).filter((f): f is IndexFilm => !!f), ...r.films.filter((f) => !front.includes(f.s))];
  const shown = order.slice(0, cap), more = order.length - shown.length;
  const [ims, bg] = await Promise.all([imgs(shown), loadImg(order[0]?.p2 ?? order[0]?.p)]);
  L.bg(ctx, W, g.H, bg, order[0]?.pc);
  let y = heading(g, example ? "Your festival" : whose(g, "festival"), "IFFK 2026  ·  Thiruvananthapuram", story ? 96 : 70);

  const w = r.where;
  const stats: [string, string][] = [
    [String(r.films.length), r.films.length === 1 ? "film" : "films"], [hoursLabel(r.minutes), "of cinema"],
    ...(w && !example ? [[String(w.days), w.days === 1 ? "day" : "days"], [String(w.theatres), w.theatres === 1 ? "theatre" : "theatres"]] as [string, string][]
      : [[String(r.countries), r.countries === 1 ? "country" : "countries"], [String(r.languages), r.languages === 1 ? "language" : "languages"]] as [string, string][]),
  ];
  const statsH = story ? 150 : 124;
  const t = r.top;
  let topH = 0, q: ReturnType<typeof fitQuote> | null = null, tLines: string[] = [];
  const ts = story ? 50 : 40;
  if (t) {
    ctx.font = L.head(ts); tLines = wrap(ctx, t.f.t, W - 2 * M, 2);
    topH = 34 + tLines.length * Math.round(ts * 1.15) + 14 + (story ? 52 : 44);
    if (story && t.line) { q = fitQuote(ctx, L, `“${t.line}”`, W - 2 * M - (L.panel ? 60 : 0), 3 * 50, 38, 32); topH += q.lines.length * q.lh + 12; }
    topH += L.panel ? 40 : 0;
  }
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
    ctx.fillStyle = L.accent; ctx.font = `600 ${story ? 26 : 22}px ${SANS}`; y += 26; ctx.fillText(example ? "Your top film" : "My top film", W / 2, y);
    ctx.fillStyle = L.text; ctx.font = L.head(ts);
    for (const l of tLines) { y += Math.round(ts * 1.15); ctx.fillText(l, W / 2, y - 6); }
    const sr = story ? 24 : 20;
    y += 14;
    drawRate(ctx, L, (W - rateWidth(ctx, sr, t.stars)) / 2, y + sr, sr, t.stars);
    y += story ? 52 : 44;
    if (q) {
      ctx.fillStyle = L.dim; ctx.font = L.quote(q.size);
      for (const l of q.lines) { y += q.lh; ctx.fillText(l, W / 2, y - q.lh * 0.28); }
    }
    ctx.textAlign = "left";
  }
  if (example) ribbon(g, "EXAMPLE");
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const runtime = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ""}`.trim() : `${m}m`);

/** The words to post with "In numbers". */
function numbersCaption(r: Recap) {
  const w = r.where;
  const bits = [plural(r.films.length, "film"), `${hoursLabel(r.minutes).replace("h", " hours").replace("m", " minutes")} of cinema`];
  if (w) bits.push(plural(w.days, "day"), plural(w.theatres, "theatre"));
  const fav = w?.topVenue && w.topVenue.n > 1 && w.topVenue.v.length === 1 ? ` Most of them at ${w.topVenue.v[0]}.` : "";
  return `My IFFK 2026 in numbers: ${bits.join(", ")}.${fav} Plan yours at https://iffk.app`;
}

/**
 * In numbers: the films and hours big, then a grid of facts about where and when you watched (days, theatres, your
 * most visited theatre, busiest day, latest and earliest shows), what (longest film, countries, languages) and how
 * you rated. Facts about where come only from films whose screening is known; the rest from every film you've seen.
 */
async function numbers(g: G, r: Recap) {
  const { ctx, L, W, story, M, footTop } = g;
  const bg = await loadImg(r.films[0]?.p2 ?? r.films[0]?.p);
  L.bg(ctx, W, g.H, bg, r.films[0]?.pc);
  let y = heading(g, whose(g, "IFFK in numbers"), "IFFK 2026  ·  Thiruvananthapuram", story ? 96 : 70);

  // the two big ones
  y += story ? 60 : 34;
  const hero: [string, string][] = [[String(r.films.length), r.films.length === 1 ? "film" : "films"], [hoursLabel(r.minutes), "of cinema"]];
  const hw = (W - 2 * M) / 2, hs = story ? 150 : 104;
  ctx.textAlign = "center";
  hero.forEach(([v, label], i) => {
    const cx = M + hw * i + hw / 2;
    ctx.fillStyle = L.accent; ctx.font = L.head(hs); ctx.fillText(v, cx, y + hs * 0.82);
    // the serif's numerals hang below the line (a 7, a 9), so the label sits clear of them
    ctx.fillStyle = L.dim; ctx.font = `500 ${story ? 30 : 24}px ${SANS}`; ctx.fillText(label, cx, y + hs * 1.12 + (story ? 20 : 14));
  });
  if (!L.panel) { ctx.strokeStyle = L.rule; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(W / 2, y + 16); ctx.lineTo(W / 2, y + hs + (story ? 40 : 30)); ctx.stroke(); }
  y += hs + (story ? 110 : 76);

  // the facts, most telling first; as many as fit
  const w = r.where;
  const t: { v: string; label: string; sub?: string }[] = [];
  if (w) {
    t.push({ v: `${w.days}`, label: w.days === 1 ? "day at the festival" : "days at the festival", sub: `of ${FEST_DAYS}` });
    t.push({ v: `${w.theatres}`, label: w.theatres === 1 ? "theatre" : "theatres", sub: `of ${FEST_THEATRES}` });
    // a tie is said as a tie: never one theatre or day picked out of several that are level
    const tv = w.topVenue;
    if (tv && w.theatres > 1 && tv.v.length === 1) t.push({ v: tv.v[0], label: "most visited theatre", sub: plural(tv.n, "film") });
    else if (tv && w.theatres > 1 && tv.v.length === 2) t.push({ v: `${tv.v[0]}\n& ${tv.v[1]}`, label: "most visited theatres", sub: `${plural(tv.n, "film")} each` });
    const bd = w.busiest;
    if (bd && bd.days.length === 1) t.push({ v: dayLabel(bd.days[0]).replace(/,/g, ""), label: "busiest day", sub: plural(bd.n, "film") });
    else if (bd && bd.days.length === w.days) t.push({ v: `${bd.n} a day`, label: "films, every day", sub: `all ${w.days} days` });
    else if (bd) t.push({ v: plural(bd.n, "film"), label: "most in a day", sub: `on ${bd.days.length} days` });
  }
  // ratings early, so a post (six facts) shows them too
  if (r.avg != null && r.rated > 1) t.push({ v: `${r.avg.toFixed(1)}★`, label: "average rating", sub: `${r.rated} films rated` });
  if (r.hi && r.lo && r.hi.v !== r.lo.v) t.push({ v: `${fmtStars(r.hi.v)}★ vs ${fmtStars(r.lo.v)}★`, label: "highest vs lowest", sub: `${plural(r.hi.n, "film")} at ${fmtStars(r.hi.v)}★, ${r.lo.n} at ${fmtStars(r.lo.v)}★` });
  if (w) {
    // the time a show started, and which film; when several started at that same time, how many, not one picked out
    const film = (s: Screening) => BY_SLUG[s.slug]?.t ?? "";
    const hour = (s: Screening) => Number(new Date(Date.parse(s.start) + 5.5 * 3600_000).toISOString().slice(11, 13));
    const owl = w.latest && (hour(w.latest) >= 22 || isAfterMidnight(w.latest.start)), lark = w.earliest && hour(w.earliest) < 10;
    if (w.latest) t.push({ v: timeLabel(w.latest.start).toUpperCase(), label: owl ? "night owl: latest start" : "latest start", sub: w.latestN > 1 ? `${w.latestN} shows at this time` : film(w.latest) });
    if (w.earliest && w.located > 1 && timeLabel(w.earliest.start) !== timeLabel(w.latest!.start)) t.push({ v: timeLabel(w.earliest.start).toUpperCase(), label: lark ? "early bird: earliest start" : "earliest start", sub: w.earliestN > 1 ? `${w.earliestN} shows at this time` : film(w.earliest) });
  }
  if (r.longest?.rt) t.push({ v: runtime(r.longest.rt), label: "longest film", sub: r.longest.t });
  t.push({ v: `${r.countries}`, label: r.countries === 1 ? "country" : "countries" });
  t.push({ v: `${r.languages}`, label: r.languages === 1 ? "language" : "languages" });

  const cols = 2, gap = story ? 22 : 18;
  const bottom = footTop - (story ? 40 : 26);
  const tileH = story ? 184 : 166;
  // a post keeps to six facts, big enough to read in a feed; a story fits more
  const rows = Math.max(1, Math.min(Math.ceil(t.length / cols), story ? 5 : 3, Math.floor((bottom - y + gap) / (tileH + gap))));
  const shown = t.slice(0, rows * cols);
  const tw = (W - 2 * M - gap) / cols;
  y += Math.max(0, (bottom - y - rows * (tileH + gap) + gap) / 2); // a short grid sits in the middle
  shown.forEach((x, i) => {
    const tx = M + (i % cols) * (tw + gap), ty = y + Math.floor(i / cols) * (tileH + gap);
    if (L.panel) L.panel(ctx, tx, ty, tw, tileH);
    else { rr(ctx, tx, ty, tw, tileH, 22); ctx.strokeStyle = L.rule; ctx.lineWidth = 1.5; ctx.stroke(); }
    const px = tx + (story ? 30 : 24), inner = tw - 2 * (story ? 30 : 24);
    // the value: as large as fits; two lines (a tie between theatres) set smaller; anything still too wide is cut short
    const lines = x.v.split("\n");
    let vs = lines.length > 1 ? (story ? 36 : 30) : story ? 64 : 50;
    const widest = () => Math.max(...lines.map((l) => ctx.measureText(l).width));
    ctx.textAlign = "left"; ctx.font = L.head(vs);
    while (widest() > inner && vs > 24) { vs -= 2; ctx.font = L.head(vs); }
    ctx.fillStyle = L.text;
    const top0 = lines.length > 1 ? ty + (story ? 46 : 38) : ty + (story ? 80 : 64);
    lines.forEach((l, k) => ctx.fillText(wrap(ctx, l, inner, 1)[0] ?? l, px, top0 + k * vs * 1.08));
    ctx.fillStyle = L.dim; ctx.font = `600 ${story ? 26 : 24}px ${SANS}`; ctx.fillText(x.label, px, ty + (story ? 122 : 106));
    if (x.sub) { ctx.fillStyle = L.faint; ctx.font = `500 ${story ? 24 : 22}px ${SANS}`; ctx.fillText(wrap(ctx, x.sub, inner, 1)[0], px, ty + (story ? 156 : 140)); }
  });
  ctx.textAlign = "left";
}

/**
 * Films I saw: a plain list, title and stars, best first and unrated last. It grows to fit: a handful of films set
 * large with their directors and the stars alongside; past 18 (12 in a post) two columns, each title on its own line
 * with the stars under it while there's room, else title and stars side by side; up to 40 in either size, then "+N more".
 */
async function filmList(g: G, seen: Seen[], total = seen.length) {
  const { ctx, L, W, story, M, footTop } = g;
  const bg = await loadImg(seen[0]?.f.p2 ?? seen[0]?.f.p);
  L.bg(ctx, W, g.H, bg, seen[0]?.f.pc);
  const n = seen.length;
  const count = n < total ? `${n} of ${total} films seen` : `${n} ${n === 1 ? "film" : "films"} seen`;
  const top = heading(g, whose(g, "IFFK films"), `IFFK 2026  ·  ${count}`, story ? 96 : 70) + (story ? 54 : 36);

  const cap = 40;
  const more = Math.max(0, n - cap);
  const list = seen.slice(0, more ? cap - 1 : cap); // room for the "+N more" line
  const cols = list.length > (story ? 18 : 12) ? 2 : 1;
  const perCol = Math.ceil((list.length + (more ? 1 : 0)) / cols);
  const bottom = footTop - (story ? 44 : 30);
  const rowH = Math.min(story ? 150 : 112, (bottom - top) / perCol);
  const stacked = cols === 2 && rowH >= 64; // title over stars; a dense post (up to 40) keeps them side by side
  const gap = 40;
  const colW = (W - 2 * M - (cols - 1) * gap) / cols;
  const y0 = top + Math.max(0, (bottom - top - perCol * rowH) * 0.42); // a short list sits a little above the middle
  const big = !stacked && rowH >= 104; // room for the director under the title
  const ts = stacked ? Math.max(18, Math.min(story ? 34 : 28, rowH * 0.36))
    : cols === 2 ? Math.max(17, Math.min(26, rowH * 0.42))
    : Math.max(20, Math.min(story ? 50 : 42, rowH * (big ? 0.3 : 0.38)));
  const r = stacked ? Math.max(6, Math.min(10, rowH * 0.1)) : cols === 2 ? Math.max(5.5, Math.min(9, rowH * 0.11)) : Math.max(7, Math.min(story ? 19 : 16, rowH * 0.12));
  const small = `500 ${Math.round(Math.max(15, r * 1.6))}px ${SANS}`;
  /** the title at full size if it fits, else a little smaller, else cut short */
  const fitTitle = (t: string, w: number) => {
    let z = ts; ctx.font = L.head(z);
    while (ctx.measureText(t).width > w && z > ts * 0.82) { z -= 1; ctx.font = L.head(z); }
    return wrap(ctx, t, w, 1)[0] ?? t;
  };

  if (L.panel) L.panel(ctx, M - 18, y0 - 10, W - 2 * M + 36, perCol * rowH + 20);
  ctx.textAlign = "left";
  list.forEach((x, i) => {
    const c = Math.floor(i / perCol), row = i % perCol;
    const lx = M + c * (colW + gap), ry = y0 + row * rowH, cy = ry + rowH / 2;
    const rated = x.stars > 0;
    if (stacked) {
      const by = ry + rowH * 0.47;
      ctx.fillStyle = L.text; ctx.fillText(fitTitle(x.f.t, colW), lx, by);
      if (rated) drawRate(ctx, L, lx, by + r * 2.1, r, x.stars);
      else { ctx.fillStyle = L.faint; ctx.font = small; ctx.fillText("not rated", lx, by + r * 2.6); }
    } else {
      ctx.font = small;
      const rw = rated ? rateWidth(ctx, r, x.stars) : (ctx.font = small, ctx.measureText("not rated").width);
      const tw = colW - rw - (cols === 2 ? 16 : 24);
      ctx.fillStyle = L.text;
      const title = fitTitle(x.f.t, tw);
      if (big && x.f.d.length) {
        ctx.fillText(title, lx, cy - ts * 0.08);
        ctx.fillStyle = L.dim; ctx.font = `500 ${Math.round(ts * 0.5)}px ${SANS}`;
        ctx.fillText(wrap(ctx, x.f.d.join(", "), tw, 1)[0] ?? "", lx, cy + ts * 0.72);
      } else ctx.fillText(title, lx, cy + ts * 0.34);
      if (rated) drawRate(ctx, L, lx + colW - rw, cy, r, x.stars);
      else { ctx.fillStyle = L.faint; ctx.font = small; ctx.textAlign = "right"; ctx.fillText("not rated", lx + colW, cy + r * 0.5); ctx.textAlign = "left"; }
    }
    if (row < perCol - 1 && !(i === list.length - 1 && !more)) {
      ctx.strokeStyle = L.rule; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(lx, ry + rowH); ctx.lineTo(lx + colW, ry + rowH); ctx.stroke();
    }
  });
  if (more) {
    const i = list.length, c = Math.floor(i / perCol), row = i % perCol;
    ctx.fillStyle = L.accent; ctx.font = `600 ${Math.round(ts * 0.8)}px ${SANS}`;
    ctx.fillText(`+${more} more`, M + c * (colW + gap), y0 + row * rowH + rowH / 2 + ts * 0.3);
  }
}

/** A diagonal band across a corner, for the example picture. */
function ribbon(g: G, text: string) {
  const { ctx, W } = g;
  ctx.save();
  ctx.translate(W - 150, 150); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = "#c2412f"; ctx.fillRect(-300, -34, 600, 68);
  ctx.fillStyle = "#fff"; ctx.font = `800 34px ${SANS}`; ctx.textAlign = "center"; ctx.fillText(text, 0, 12);
  ctx.restore();
}

/** My ratings: the films you rated, best first, each with its poster and stars. */
async function ratings(g: G, rated: Seen[]) {
  const { ctx, L, W, story, M, footTop } = g;
  const cap = story ? 7 : 5;
  const shown = rated.slice(0, cap), more = rated.length - shown.length;
  const [ims, bg] = await Promise.all([imgs(shown.map((x) => x.f)), loadImg(shown[0]?.f.p2 ?? shown[0]?.f.p)]);
  L.bg(ctx, W, g.H, bg, shown[0]?.f.pc);
  let y = heading(g, whose(g, "ratings"), `IFFK 2026  ·  ${rated.length} ${rated.length === 1 ? "film" : "films"} rated`, story ? 96 : 70);
  y += story ? 40 : 28;
  const bottom = footTop - (more ? 70 : 30);
  const rowH = Math.min(story ? 200 : 170, (bottom - y) / shown.length);
  y += Math.max(0, (bottom - y - rowH * shown.length) / 2.4); // a short list sits in the middle, not at the top
  const pw = (rowH - 22) / 1.48;
  if (L.panel) L.panel(ctx, M - 16, y - 12, W - 2 * M + 32, rowH * shown.length + 14);
  shown.forEach((x, i) => {
    const ry = y + i * rowH;
    cover(ctx, L, x.f, ims[i], M, ry + 4, pw, rowH - 22);
    const tx = M + pw + 26, tw = W - M - tx;
    ctx.fillStyle = L.accent; ctx.font = L.head(Math.min(40, rowH * 0.24)); ctx.fillText(String(i + 1), tx, ry + rowH * 0.32);
    const nW = ctx.measureText(String(i + 1)).width + 16;
    ctx.fillStyle = L.text; ctx.font = L.head(Math.min(40, rowH * 0.22));
    ctx.fillText(wrap(ctx, x.f.t, tw - nW, 1)[0], tx + nW, ry + rowH * 0.32);
    ctx.fillStyle = L.dim; ctx.font = `400 ${Math.min(26, rowH * 0.14)}px ${SANS}`;
    ctx.fillText(wrap(ctx, [x.f.d[0], x.f.c[0]].filter(Boolean).join("  ·  "), tw, 1)[0] ?? "", tx, ry + rowH * 0.52);
    const sr = Math.min(22, rowH * 0.11);
    drawRate(ctx, L, tx, ry + rowH * 0.72, sr, x.stars);
    if (i < shown.length - 1 && !L.panel) { ctx.strokeStyle = L.rule; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tx, ry + rowH - 9); ctx.lineTo(W - M, ry + rowH - 9); ctx.stroke(); }
  });
  if (more) { ctx.fillStyle = L.dim; ctx.font = `500 ${story ? 28 : 24}px ${SANS}`; ctx.textAlign = "center"; ctx.fillText(`and ${more} more`, W / 2, footTop - 34); ctx.textAlign = "left"; }
}

/** One film with your rating, and the delegates' rating beside it when there is one. */
async function oneFilm(g: G, x: Seen, dele: { avg: number; n: number } | null) {
  const { ctx, L, W, story, M, footTop } = g;
  const im = await loadImg(x.f.p2 ?? x.f.p);
  L.bg(ctx, W, g.H, im, x.f.pc);
  ctx.textAlign = "center"; ctx.fillStyle = L.accent; ctx.font = `600 ${story ? 30 : 24}px ${SANS}`;
  ctx.fillText(g.name ? `${g.name.split(/\s+/)[0]}’s rating  ·  IFFK 2026` : "My rating  ·  IFFK 2026", W / 2, story ? 128 : 92);
  ctx.textAlign = "left";
  const meta = [x.f.d[0], x.f.c[0], x.f.y].filter(Boolean).join("  ·  ");
  if (story) {
    const ts = 66; ctx.font = L.head(ts); const tl = wrap(ctx, x.f.t, W - 2 * M, 2);
    const below = tl.length * 76 + 50 + 150 + (dele ? 70 : 0) + 40;
    const box = poster(ctx, L, im, x.f, M, 176, W - 2 * M, footTop - 40 - below - 176, "center");
    let y = box.y + box.h + 30;
    ctx.textAlign = "center"; ctx.fillStyle = L.text; ctx.font = L.head(ts);
    for (const l of tl) { y += 76; ctx.fillText(l, W / 2, y - 14); }
    ctx.fillStyle = L.dim; ctx.font = `400 28px ${SANS}`; y += 46; ctx.fillText(meta, W / 2, y - 8);
    const sr = 46; y += 30;
    drawStars(ctx, L, (W - starsWidth(sr) + sr * 2) / 2 - sr, y + sr, sr, x.stars);
    y += sr * 2 + 12;
    ctx.fillStyle = L.text; ctx.font = L.head(44); ctx.fillText(`${fmtStars(x.stars)} / 5`, W / 2, y + 30);
    if (dele) { ctx.fillStyle = L.dim; ctx.font = `500 28px ${SANS}`; ctx.fillText(`Delegates: ★ ${dele.avg.toFixed(1)} from ${dele.n} ratings`, W / 2, y + 88); }
    ctx.textAlign = "left";
  } else {
    const ratio = im ? im.height / im.width : 1.5;
    const ph = footTop - 50 - 130, pw = Math.min(520, ph / ratio);
    const box = poster(ctx, L, im, x.f, M, 130, pw, ph, "left");
    const cx = M + box.w + 44, cw = W - M - cx;
    let ts = 56; ctx.font = L.head(ts); let tl = wrap(ctx, x.f.t, cw);
    if (tl.length > 3) { ts = 44; ctx.font = L.head(ts); tl = wrap(ctx, x.f.t, cw, 4); }
    const blockH = tl.length * ts * 1.15 + 40 + 110 + 60 + (dele ? 60 : 0);
    let y = box.y + Math.max(0, (box.h - blockH) / 2);
    ctx.fillStyle = L.text; ctx.font = L.head(ts);
    for (const l of tl) { y += ts * 1.15; ctx.fillText(l, cx, y); }
    ctx.fillStyle = L.dim; ctx.font = `400 24px ${SANS}`; y += 40;
    wrap(ctx, meta, cw, 2).forEach((l, i) => ctx.fillText(l, cx, y + i * 30));
    const sr = Math.min(32, cw / 12.5); y += 60;
    drawStars(ctx, L, cx, y + sr, sr, x.stars);
    y += sr * 2 + 50;
    ctx.fillStyle = L.text; ctx.font = L.head(48); ctx.fillText(`${fmtStars(x.stars)} / 5`, cx, y);
    if (dele) { ctx.fillStyle = L.dim; ctx.font = `500 24px ${SANS}`; wrap(ctx, `Delegates: ★ ${dele.avg.toFixed(1)} from ${dele.n} ratings`, cw, 2).forEach((l, i) => ctx.fillText(l, cx, y + 52 + i * 30)); }
  }
}

/** My must-see list: the posters, must-sees first. */
async function shortlist(g: G, films: IndexFilm[]) {
  const { ctx, L, W, story, M, footTop } = g;
  const cap = story ? 9 : 6;
  const shown = films.slice(0, cap), more = films.length - shown.length;
  const [ims, bg] = await Promise.all([imgs(shown), loadImg(shown[0]?.p2 ?? shown[0]?.p)]);
  L.bg(ctx, W, g.H, bg, shown[0]?.pc);
  const y = heading(g, "Don’t miss these", `${whose(g, "IFFK 2026 list")}  ·  ${films.length} ${films.length === 1 ? "film" : "films"}`, story ? 96 : 70);
  const gTop = y + (story ? 50 : 34);
  grid(ctx, L, shown, ims, more, M, gTop, W - 2 * M, footTop - 50 - gTop);
}

/** My plan for the day: time, poster, film and venue, in order. */
async function plan(g: G, p: { day: string; items: { f: IndexFilm; s: Screening }[] }) {
  const { ctx, L, W, story, M, footTop } = g;
  const cap = story ? 6 : 4;
  const shown = p.items.slice(0, cap), more = p.items.length - shown.length;
  const [ims, bg] = await Promise.all([imgs(shown.map((x) => x.f)), loadImg(shown[0]?.f.p2 ?? shown[0]?.f.p)]);
  L.bg(ctx, W, g.H, bg, shown[0]?.f.pc);
  let y = heading(g, dayLong(p.day).replace(/,? \d{4}$/, ""), `${whose(g, "IFFK day")}  ·  ${p.items.length} ${p.items.length === 1 ? "screening" : "screenings"}`, story ? 96 : 70);
  y += story ? 44 : 30;
  const bottom = footTop - (more ? 70 : 30);
  const rowH = Math.min(story ? (shown.length <= 2 ? 300 : 230) : (shown.length <= 2 ? 240 : 190), (bottom - y) / shown.length);
  y += Math.max(0, (bottom - y - rowH * shown.length) / 2.4); // a short day sits in the middle, not at the top
  const pw = (rowH - 26) / 1.48, timeW = story ? 170 : 150;
  if (L.panel) L.panel(ctx, M - 16, y - 12, W - 2 * M + 32, rowH * shown.length + 14);
  shown.forEach((x, i) => {
    const ry = y + i * rowH;
    ctx.fillStyle = L.accent; ctx.font = L.head(Math.min(44, rowH * 0.22));
    const t = timeLabel(x.s.start).replace(/\s?(AM|PM)$/, ""), ap = timeLabel(x.s.start).match(/(AM|PM)$/)?.[1] ?? "";
    ctx.fillText(t, M, ry + rowH * 0.36);
    ctx.fillStyle = L.dim; ctx.font = `600 ${Math.min(24, rowH * 0.12)}px ${SANS}`; ctx.fillText(ap + (isAfterMidnight(x.s.start) ? " (late)" : ""), M, ry + rowH * 0.36 + 32);
    cover(ctx, L, x.f, ims[i], M + timeW, ry + 6, pw, rowH - 26);
    const tx = M + timeW + pw + 24, tw = W - M - tx;
    ctx.fillStyle = L.text; ctx.font = L.head(Math.min(38, rowH * 0.18));
    wrap(ctx, x.f.t, tw, 2).forEach((l, j) => ctx.fillText(l, tx, ry + rowH * 0.3 + j * Math.min(44, rowH * 0.2)));
    const v = VENUES[x.s.venue];
    ctx.fillStyle = L.dim; ctx.font = `400 ${Math.min(26, rowH * 0.12)}px ${SANS}`;
    ctx.fillText(wrap(ctx, `${x.s.venue}${v?.area ? `, ${v.area}` : ""}`, tw, 1)[0] ?? "", tx, ry + rowH * 0.74);
    if (i < shown.length - 1 && !L.panel) { ctx.strokeStyle = L.rule; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(M, ry + rowH - 10); ctx.lineTo(W - M, ry + rowH - 10); ctx.stroke(); }
  });
  if (more) { ctx.fillStyle = L.dim; ctx.font = `500 ${story ? 28 : 24}px ${SANS}`; ctx.textAlign = "center"; ctx.fillText(`and ${more} more`, W / 2, footTop - 34); ctx.textAlign = "left"; }
}
