"use client";
import { EVENT_LABEL, sectionCode } from "@/lib/sections";
import { DelegateFact } from "./delegate";
import { usePosterRating } from "@/lib/pulse";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ViewTransition, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { I, PickIcon } from "./icons";
import { actions, useStore } from "@/lib/store";
import { fmtRuntime, BY_SLUG, origTitle } from "@/lib/data";
import type { IndexFilm } from "@/lib/types";
import { ProviderIcon } from "./facetlogo";
import { MatchChip } from "./match";

/* ---------------- tab bar ---------------- */
const TABS = [
  { href: "/", label: "Programme", icon: I.programme },
  { href: "/browse/", label: "Browse", icon: I.browse },
  { href: "/search/", label: "Search", icon: I.search },
  { href: "/list/", label: "My festival", icon: I.list },
  { href: "/schedule/", label: "Schedule", icon: I.schedule },
];

const warmed = new Set<string>(); // tabs already fetched ahead in this visit

/*
 * Back button, app-style. Tab taps don't pile up history: from Home the first tab is added on top of Home (so Back
 * returns there), and after that tabs replace each other. Film pages and other links still add a step. The Home tab
 * goes back down to the Home step instead of adding another, so Back from Home leaves the app.
 * NAV keeps how many steps sit above Home in this visit (only known when this visit started at Home).
 */
const NAV = "iffk26.nav"; // sessionStorage: { home: true when Home is under us, depth: steps above it }
type Nav = { home: boolean; depth: number };
const readNav = (): Nav => { try { return { home: false, depth: 0, ...JSON.parse(sessionStorage.getItem(NAV) || "{}") }; } catch { return { home: false, depth: 0 }; } };
const saveNav = (n: Nav) => { try { sessionStorage.setItem(NAV, JSON.stringify(n)); } catch {} };
const how = { popping: false, replacing: false, ignorePop: 0 }; // what the next page change is; ignorePop = Back steps a closing sheet took itself

function useNavDepth(path: string) {
  useEffect(() => {
    const pop = () => { if (how.ignorePop > 0) { how.ignorePop--; return; } how.popping = true; };
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []);
  const first = useRef(true);
  useEffect(() => {
    const n = readNav();
    if (path === "/") { n.home = true; n.depth = 0; }
    else if (first.current) { if (!sessionStorage.getItem(NAV)) { n.home = false; n.depth = 0; } } // opened straight on a page
    else if (how.popping) n.depth = Math.max(0, n.depth - 1);
    else if (!how.replacing) n.depth += 1;
    first.current = false; how.popping = false; how.replacing = false;
    saveNav(n);
  }, [path]);
}

export function TabBar() {
  const path = usePathname() || "/";
  const router = useRouter();
  useNavDepth(path);
  const go = (e: MouseEvent, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab etc.: leave it to the browser
    e.preventDefault();
    if (path === href) { window.scrollTo({ top: 0, behavior: "smooth" }); return; } // tapping the open tab: back to the top
    const n = readNav();
    if (href === "/") {
      if (n.home && n.depth > 0 && n.depth <= 30) history.go(-n.depth); // straight back down to Home
      else { how.replacing = true; router.replace("/"); }
    } else if (path === "/") router.push(href); // first step away from Home: Back returns to it
    else { how.replacing = true; router.replace(href); }
  };
  const warm = (href: string) => { if (!warmed.has(href) && href !== path) { warmed.add(href); router.prefetch(href); } };
  const n = useStore((s) => Object.entries(s.list).filter(([slug, e]) => (e.pick === "must" || e.pick === "maybe") && BY_SLUG[slug]).length);
  const active = (h: string) => (h === "/" ? path === "/" || path.startsWith("/films") || path.startsWith("/film/") : path.startsWith(h.replace(/\/$/, "")));
  return (
    <div className="tabbar ui">
      <nav aria-label="Main">
        {TABS.map((t) => {
          const on = active(t.href);
          const Icon = t.icon;
          return (
            // not fetched ahead on every page load (2 requests per tab, 10 per visit); a tap fetches just that page,
            // and on a computer, hovering a tab fetches it ahead once
            <Link key={t.href} href={t.href} className="tab press" aria-current={on ? "page" : undefined} prefetch={false}
              onClick={(e) => go(e, t.href)} onPointerEnter={(e) => { if (e.pointerType === "mouse") warm(t.href); }}>
              <Icon on={on} />
              {t.label}
              {t.href === "/list/" && n > 0 && <span className="badge">{n}</span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/* ---------------- sticky top bar ---------------- */
export function TopBar({ title, back = true, right, always }: { title?: string; back?: boolean; right?: ReactNode; always?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={`topbar ui ${scrolled ? "scrolled" : ""} ${always ? "always" : ""}`}>
      {back && (
        <button className="iconbtn press" aria-label="Back" onClick={() => (history.length > 1 ? router.back() : router.push("/"))}>
          <I.back />
        </button>
      )}
      <div className="ttl">{title}</div>
      {right}
    </header>
  );
}

/* ---------------- poster ---------------- */
/**
 * When a finger lands on a link to a film (components/netstatus.tsx), that link's poster gets ready to morph.
 * Posters sign up here by film, so a tap reaches only the posters of that film (no listener per poster).
 */
const armers = new Map<string, Set<(el: Element) => void>>();
export function armPoster(slug: string, el: Element) { armers.get(slug)?.forEach((fn) => fn(el)); }

export function Poster({ f, width, priority, noMark, hero }: { f: Pick<IndexFilm, "p" | "t" | "s"> & { pc?: string | null; p2?: string | null; sec?: string; ev?: IndexFilm["ev"]; wp?: boolean }; width?: number; priority?: boolean; /** hide the Must see / Maybe badge where the row already says it */ noMark?: boolean;
  /** the film page's own poster: the tapped poster grows into it */ hero?: boolean }) {
  // the delegates' rating as a tag on the poster, wherever there is one (3 or more ratings); not on the film page's
  // own poster (the page shows it big) or on thumbnails too small to read
  const rating = usePosterRating(f.s);
  const dr = !hero && (width ?? 118) >= 52 && rating ? rating : null;
  const code = sectionCode(f.sec);
  const [broken, setBroken] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [near, setNear] = useState(!!priority);
  const box = useRef<HTMLDivElement>(null);
  const pick = useStore((s) => s.list[f.s]?.pick);
  // the poster of the link you touch carries a name for a moment, so it can grow into the film page's poster.
  // Only that one poster: the same film can be on screen twice, and two of a name would spoil the transition.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (hero) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const on = (el: Element) => {
      if (!box.current) return;
      const zone = el.closest(".tile, .row, .slot, .nowcard, .likes-item, .myreview, li") ?? el;
      if (!zone.contains(box.current)) return;
      setArmed(true); clearTimeout(t); t = setTimeout(() => setArmed(false), 2500);
    };
    const set = armers.get(f.s) ?? new Set();
    set.add(on); armers.set(f.s, set);
    return () => { set.delete(on); if (!set.size) armers.delete(f.s); clearTimeout(t); };
  }, [f.s, hero]);
  useEffect(() => {
    if (near || !box.current) return;
    if (!("IntersectionObserver" in window)) { setNear(true); return; }
    // load only what is on screen or about to be; shelves scroll sideways, so look a little further horizontally
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: "300px 260px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, [near]);
  return (
    <ViewTransition name={hero || armed ? `poster-${f.s}` : undefined} share="morph" default="none">
    <div ref={box} className={`poster${pick === "skip" ? " skipped" : ""}`} style={{ ...(width ? { width } : {}), ...(f.pc ? { background: f.pc } : {}) }}>
      {f.p && !broken && near ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={f.p} srcSet={f.p2 ? `${f.p} 240w, ${f.p2} 480w` : undefined} sizes={`${width ?? 118}px`} alt="" width={240} height={360} loading="eager" fetchPriority={priority ? "high" : "auto"} decoding="async"
          referrerPolicy="no-referrer" className={loaded ? "in" : ""} ref={(el) => { if (el?.complete && el.naturalWidth) setLoaded(true); }}
          onLoad={() => setLoaded(true)} onError={() => setBroken(true)} />
      ) : (!f.p || broken) ? (
        <div className="ph"><span>{f.t}</span></div>
      ) : null}
      {code && <span className={`seccode${(width ?? 118) < 80 ? " small" : ""}`} title={f.sec} aria-label={f.sec}>{code}</span>}
      {f.ev && <span className={`evband${(width ?? 118) < 80 ? " small" : ""}`}>{(width ?? 118) < 80 ? (f.ev === "opening" ? "Opening" : "Closing") : EVENT_LABEL[f.ev]}</span>}
      {f.wp && !f.ev && <span className={`evband wp${(width ?? 118) < 80 ? " small" : ""}`}>{(width ?? 118) < 80 ? "Premiere" : "World premiere"}</span>}
      {dr && (
        <span className={`ratetag${(width ?? 118) < 80 ? " small" : ""}${f.ev || f.wp ? " overband" : ""}`} aria-label={`Delegates rate it ${dr.toFixed(1)} out of 5`}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M12 2.8l2.8 6 6.5.7-4.9 4.4 1.4 6.4L12 17.1l-5.8 3.2 1.4-6.4-4.9-4.4 6.5-.7z" /></svg>{dr.toFixed(1)}
        </span>
      )}
      {pick && !noMark && <span className={`mark ${pick}`} role="img" aria-label={pick === "must" ? "Must see" : pick === "maybe" ? "Maybe" : pick === "skip" ? "Not interested" : "Seen"}><PickIcon pick={pick} size={pick === "seen" ? 12 : 13} /></span>}
    </div>
    </ViewTransition>
  );
}

export function Tile({ f, sub, rank }: { f: IndexFilm; sub?: string; /** place in a top-10 shelf: a big numeral behind the poster, streaming-app style */ rank?: number }) {
  const skip = useStore((s) => s.list[f.s]?.pick === "skip");
  return (
    <Link href={`/film/${f.s}/`} className={`tile press${skip ? " skipped" : ""}${rank ? " ranked" : ""}`} prefetch={false}>
      {rank && <span className="rank" aria-label={`Number ${rank}`}><span aria-hidden="true">{rank}</span></span>}
      <Poster f={f} />
      <div className="t">{f.t}</div>
      {origTitle(f) && <div className="o">{origTitle(f)}</div>}
      <div className="m">{sub ?? [f.c[0], f.y].filter(Boolean).join(", ")}</div>
    </Link>
  );
}

const QUICK = [
  { key: "must", label: "Must see", done: "Added to Must see" },
  { key: "maybe", label: "Maybe", done: "Added to Maybe" },
  { key: "seen", label: "Seen", done: "Marked as seen. Open the film to rate it" },
] as const;

/** Must see / Maybe / Seen / Not interested right on a list row, without opening the film. */
function QuickPicks({ slug, title }: { slug: string; title: string }) {
  const pick = useStore((s) => s.list[slug]?.pick);
  const set = (key: "must" | "maybe" | "seen" | "skip", done: string) => {
    const off = pick === key;
    actions.setPick(slug, off ? null : key);
    toast(off ? (key === "skip" ? "Back in your lists" : "Removed from your list") : done);
  };
  return (
    <div className="quickpicks" role="group" aria-label={`Add ${title} to my festival`}>
      {QUICK.map((p) => (
        <button key={p.key} className="qp press" aria-pressed={pick === p.key} onClick={() => set(p.key, p.done)}>
          {p.label}
        </button>
      ))}
      <button className="qp skip press" aria-pressed={pick === "skip"} aria-label="Not interested" title="Not interested"
        onClick={() => set("skip", "Marked not interested")}><PickIcon pick="skip" size={14} /></button>
    </div>
  );
}

export function Row({ f, quick }: { f: IndexFilm; /** show Must see / Maybe / Seen buttons on the row */ quick?: boolean }) {
  const rt = fmtRuntime(f.rt);
  const skip = useStore((s) => s.list[f.s]?.pick === "skip");
  if (quick) return (
    // the title link stretches over the whole row, so the row still opens the film and the buttons stay separate
    <div className={`row press stretch${skip ? " skipped" : ""}`}>
      <Poster f={f} width={64} />
      <div>
        <h3><Link href={`/film/${f.s}/`} className="stretchlink" prefetch={false} aria-label={skip ? `${f.t}, not interested` : undefined}>{f.t}</Link></h3>
        <RowBody f={f} rt={rt} />
        <QuickPicks slug={f.s} title={f.t} />
      </div>
    </div>
  );
  return (
    <Link href={`/film/${f.s}/`} className={`row press${skip ? " skipped" : ""}`} prefetch={false} aria-label={skip ? `${f.t}, not interested` : undefined}>
      <Poster f={f} width={64} />
      <div>
        <h3>{f.t}</h3>
        <RowBody f={f} rt={rt} />
      </div>
    </Link>
  );
}

function RowBody({ f, rt }: { f: IndexFilm; rt: string | null | undefined }) {
  return (
      <>
        {origTitle(f) && <div className="orig">{origTitle(f)}</div>}
        <div className="meta">{[f.y, f.c.slice(0, 2).join(", ") + (f.c.length > 2 ? ` +${f.c.length - 2}` : ""), rt].filter(Boolean).join("  ·  ")}</div>
        {f.d.length > 0 && <div className="by">{f.d.join(", ")}</div>}
        <div className="facts">
          <MatchChip f={f} />
          <DelegateFact slug={f.s} />
          {f.ev && <span className="fact event">{EVENT_LABEL[f.ev]}</span>}
          {f.wp && <span className="fact event wp">World premiere</span>}
          {f.sc != null && <span className="fact score" title="Online audiences (IMDb, Letterboxd, MUBI), out of 10">★ {f.sc.toFixed(1)}/10</span>}
          {f.win > 0 && <span className="fact win">{f.win} award{f.win > 1 ? "s" : ""}</span>}
          {f.ott.length > 0 && <span className="fact stream withlogo" style={{ gap: 5 }}><ProviderIcon name={f.ott[0]} />{f.ott[0]}</span>}
          {f.g.slice(0, 2).map((g) => <span key={g} className="fact">{g}</span>)}
        </div>
      </>
  );
}

export function Shelf({ title, sub, href, films, tileSub, total, top10 }: { title: string; sub?: string; href?: string; films: IndexFilm[]; tileSub?: (f: IndexFilm) => string; total?: number; /** a real ranking: show the first 10, numbered */ top10?: boolean }) {
  if (!films.length) return null;
  const all = total ?? films.length; // what "See all" opens, which may hold more than the shelf shows
  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{title}</h2>
        {href && <Link href={href} className="press" prefetch={false}>See all {all > 12 ? all : ""}</Link>}
      </div>
      {sub && <p className="shelf-sub">{sub}</p>}
      <div className="rail">
        {films.slice(0, top10 ? 10 : 16).map((f, i) => <Tile key={f.s} f={f} sub={tileSub?.(f)} rank={top10 ? i + 1 : undefined} />)}
      </div>
    </section>
  );
}

/* ---------------- bottom sheet ---------------- */
/*
 * The phone's Back button closes what's open on top (a sheet, a full-screen preview) instead of leaving the page or
 * the app. Opening adds a history step on the same address (keeping the router's own state in it); Back takes that
 * step and closes only the topmost; closing any other way (×, the scrim, a swipe, Escape) takes the step back itself.
 */
let overlays = 0;
export function useBackToClose(open: boolean, onClose: () => void) {
  const cb = useRef(onClose);
  cb.current = onClose;
  useEffect(() => {
    if (!open) return;
    const my = ++overlays;
    try { history.pushState({ ...(history.state ?? {}), __overlay: my }, ""); } catch {}
    let popped = false;
    const pop = () => {
      if ((history.state?.__overlay ?? 0) >= my) return; // Back closed something above this one
      popped = true; how.popping = false; // not a page change, so My festival's Back count stays right
      cb.current();
    };
    addEventListener("popstate", pop);
    return () => {
      removeEventListener("popstate", pop);
      overlays = my - 1;
      if (!popped && history.state?.__overlay === my) { how.ignorePop++; history.back(); }
    };
  }, [open]);
}

export function Sheet({ open, onClose, title, children, right }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; right?: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  useEffect(() => setMounted(true), []);
  useBackToClose(open, onClose);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", esc); };
  }, [open, onClose]);
  if (!mounted || !open) return null;
  const start = (e: React.PointerEvent) => { drag.current = { y: e.clientY, dy: 0 }; (e.target as Element).setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => {
    if (!drag.current || !ref.current) return;
    drag.current.dy = Math.max(0, e.clientY - drag.current.y);
    ref.current.style.transform = `translateY(${drag.current.dy}px)`;
  };
  const end = () => {
    if (!drag.current || !ref.current) return;
    if (drag.current.dy > 90) onClose();
    else { ref.current.style.transition = "transform .2s"; ref.current.style.transform = ""; setTimeout(() => ref.current && (ref.current.style.transition = ""), 200); }
    drag.current = null;
  };
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" ref={ref} role="dialog" aria-modal="true" aria-label={title}>
        <div className="grab ui" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><i /></div>
        {(title || right) && (
          <div className="sheet-head ui">
            <h2>{title}</h2>
            {right ?? <button className="iconbtn press" onClick={onClose} aria-label="Close"><I.close /></button>}
          </div>
        )}
        <div className="sheet-body">{children}</div>
      </div>
    </>,
    document.body,
  );
}

/* ---------------- toast ---------------- */
let toastSet: ((s: string | null) => void) | null = null;
export function toast(msg: string) { toastSet?.(msg); }
export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { toastSet = setMsg; return () => { toastSet = null; }; }, []);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 2200); return () => clearTimeout(t); }, [msg]);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

/* ---------------- service worker ---------------- */
export function SWRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    // lists saved before the backend existed are sent once, a little after start-up so it never slows the app
    const t = setTimeout(() => { actions.syncToServer().catch(() => {}); }, 4000);
    return () => clearTimeout(t);
  }, []);
  return null;
}
