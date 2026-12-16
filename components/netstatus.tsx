"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { FILMS, SCHEDULED_SLUGS } from "@/lib/data";
import { getState } from "@/lib/store";
import { armPoster, toast } from "./ui";
import { track } from "@/lib/track";

/**
 * Feedback while a page is on its way, so a tap never looks ignored on a weak festival-venue connection:
 * a thin bar at once, "Loading… the connection is slow" after a few seconds, and after longer a card that says
 * what is happening, with a tip to save the festival for offline. Offline, it says what still works.
 */

const SAVED_KEY = "iffk26.offline";
type Saved = { at: number; films: number; build?: string };
export const readSaved = (): Saved | null => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "null"); } catch { return null; } };

const SLOW_MS = 3500, STUCK_MS = 12000;
type Phase = "idle" | "busy" | "slow" | "stuck" | "offline";

function Progress() {
  const path = usePathname() || "/";
  const params = useSearchParams();
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const here = path + (params?.toString() ? `?${params}` : "");
  const shown = useRef(here); // the page on screen
  const target = useRef<string | null>(null);
  const startedAt = useRef(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [saved, setSaved] = useState<Saved | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };

  // one spelling for an address, so the same page always compares equal: "?from=14:05" in a link and "?from=14%3A05"
  // as the app reads it back are the same page (comparing them as text left the loading bar waiting for ever)
  const norm = (u: URL) => {
    const p = u.pathname.endsWith("/") ? u.pathname : u.pathname + "/";
    const q = new URLSearchParams(u.search).toString();
    return p + (q ? `?${q}` : "");
  };
  const start = (to: string) => {
    // only moves to another page: a tap on the tab you're already on (it scrolls to the top, the address keeps its
    // "?day=…") or a change of filter on the same page doesn't load anything, and would leave the bar waiting
    if (to.split("?")[0] === norm(new URL(shown.current, location.origin)).split("?")[0]) return;
    clear(); target.current = to; startedAt.current = Date.now();
    setSaved(readSaved());
    const film = to.match(/^\/film\/([^/]+)\//)?.[1] ?? null;
    if (!navigator.onLine) { setPhase("offline"); track("net", film, "offline"); return; }
    timers.current.push(setTimeout(() => setPhase("busy"), 150)); // instant pages never flash the bar
    timers.current.push(setTimeout(() => setPhase("slow"), SLOW_MS));
    timers.current.push(setTimeout(() => { setPhase("stuck"); track("net", film, "stuck", STUCK_MS / 1000); }, STUCK_MS));
  };

  // the page changed: done
  useEffect(() => {
    shown.current = here;
    if (!target.current) return;
    // a different page than the one asked for (e.g. it changed its own address on arrival): still done, the tap was answered
    if (startedAt.current && Date.now() - startedAt.current >= SLOW_MS) track("net", target.current?.match(/^\/film\/([^/]+)\//)?.[1] ?? null, "slow", Math.round((Date.now() - startedAt.current) / 100) / 10);
    target.current = null; startedAt.current = 0; clear();
    setPhase((p) => (p === "idle" ? p : "idle"));
  }, [here]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
      start(norm(u));
    };
    // a finger on a link: start fetching that page a moment before the tap ends (a tap takes 100–300 ms to become a
    // click). Not when the finger moves or the browser takes over to scroll: a scroll through a list fetches nothing.
    const fetched = new Set<string>();
    let pending: { a: HTMLAnchorElement; x: number; y: number; t: ReturnType<typeof setTimeout> } | null = null;
    const linkOf = (e: Event) => {
      const a = (e.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank") return null;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/admin")) return null;
      return { a, u };
    };
    const fire = () => {
      if (!pending) return;
      const { a } = pending; clearTimeout(pending.t); pending = null;
      const u = new URL(a.href, location.href);
      const film = u.pathname.match(/^\/film\/([^/]+)\/?$/)?.[1];
      if (film) armPoster(film, a);
      const to = norm(u);
      if (fetched.has(to) || to.split("?")[0] === norm(new URL(shown.current, location.origin)).split("?")[0]) return;
      fetched.add(to);
      try { routerRef.current.prefetch(to); } catch {}
    };
    const cancel = () => { if (pending) { clearTimeout(pending.t); pending = null; } };
    const onDown = (e: PointerEvent) => {
      cancel();
      if (e.button > 0) return;
      const l = linkOf(e);
      if (!l) return;
      pending = { a: l.a, x: e.clientX, y: e.clientY, t: setTimeout(fire, 90) };
    };
    const onMove = (e: PointerEvent) => { if (pending && Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 10) cancel(); };
    const onUp = () => fire(); // a quick tap: fetch now, ahead of the click
    const onPop = () => setTimeout(() => { const to = norm(new URL(location.href)); if (to !== norm(new URL(shown.current, location.origin))) start(to); }, 0);
    const off = () => toast("You’re offline. Your lists and plan still work.");
    const on = () => { toast("Back online"); setPhase((p) => (p === "offline" ? "idle" : p)); };
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointerdown", onDown, { capture: true, passive: true });
    document.addEventListener("pointermove", onMove, { capture: true, passive: true });
    document.addEventListener("pointerup", onUp, { capture: true, passive: true });
    document.addEventListener("pointercancel", cancel, { capture: true, passive: true }); // the browser took over: a scroll
    window.addEventListener("popstate", onPop);
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => { document.removeEventListener("click", onClick, true); document.removeEventListener("pointerdown", onDown, true); document.removeEventListener("pointermove", onMove, true); document.removeEventListener("pointerup", onUp, true); document.removeEventListener("pointercancel", cancel, true); window.removeEventListener("popstate", onPop); window.removeEventListener("offline", off); window.removeEventListener("online", on); clear(); };
  }, []);

  const dismiss = () => { clear(); setPhase("idle"); };
  const retry = () => { if (target.current) { track("net", null, "retry"); location.assign(target.current); } };
  const tip = saved
    ? <p>You saved the festival for offline, so films and the schedule open from your phone even when the network can’t.</p>
    : <p>Tip: on good Wi‑Fi, tap <Link href="/profile/#offline" onClick={dismiss}>Save for offline</Link> in Profile or on the Schedule page. The schedule, every film and its poster then open straight from your phone, with or without signal.</p>;

  return (
    <>
      {(phase === "busy" || phase === "slow" || phase === "stuck") && <div className="navbar-progress" aria-hidden />}
      {phase === "slow" && <div className="netpill" role="status">Loading… the connection is slow</div>}
      {(phase === "stuck" || phase === "offline") && (
        <div className="netcard" role="alert">
          <b>{phase === "offline" ? "You’re offline" : "Still loading"}</b>
          {phase === "offline"
            ? <p>Your lists, plan and ratings are on this phone and still work. Pages you saved or opened before will open; the rest need a connection.</p>
            : <p>The internet here seems very slow. The page opens as soon as it arrives; you can keep using the app meanwhile.</p>}
          {tip}
          <div className="netcard-btns">
            <button className="btn quiet press" onClick={dismiss}>{phase === "offline" ? "OK" : "Keep waiting"}</button>
            {phase === "stuck" && <button className="btn quiet press" onClick={retry}>Try again</button>}
          </div>
        </div>
      )}
    </>
  );
}

export function NetStatus() {
  return <><Suspense fallback={null}><Progress /></Suspense><AutoSave /></>;
}

/* ---------- save for offline ---------- */

const PAGES = "iffk-pages-v1", IMG = "iffk-img-v1", OFFLINE = "iffk-offline-v1";
const CORE = ["/", "/films/", "/schedule/", "/search/", "/browse/", "/list/", "/taste/", "/trending/", "/gems/", "/profile/", "/taste.json", "/search-extra.json"];
const AUTO_KEY = "iffk26.offlineAuto";
const SAVED_EVENT = "iffk:offline-saved";

/**
 * Fetches pages and small posters into the phone's cache, four at a time, plus the scripts the pages need.
 * "all": every scheduled film (Save for offline). "mine": just the films on your list (the quiet automatic save).
 */
async function saveForOffline(scope: "all" | "mine", onStep: (done: number, total: number) => void) {
  const list = getState().list;
  const films = scope === "mine"
    ? FILMS.filter((f) => list[f.s] && list[f.s].pick !== "skip")
    : FILMS.filter((f) => SCHEDULED_SLUGS.size === 0 || SCHEDULED_SLUGS.has(f.s));
  const pages = [...CORE, ...films.map((f) => `/film/${f.s}/`)];
  const posters = films.map((f) => f.p).filter((p): p is string => !!p && p.startsWith("/"));
  const [pc, ic, oc] = await Promise.all([caches.open(PAGES), caches.open(IMG), caches.open(OFFLINE)]);
  const assets = new Set<string>();
  const jobs: (() => Promise<void>)[] = [
    ...pages.map((u, i) => async () => {
      const r = await fetch(u, { credentials: "same-origin" });
      if (!r.ok) return;
      // the scripts and styles a page needs to come alive: the same for every film, so read them from the first few
      if (u.endsWith("/") && i < CORE.length + 1) { const html = await r.clone().text(); for (const m of html.matchAll(/["'](\/_next\/static\/[^"'?#\s]+)/g)) assets.add(m[1]); }
      await pc.put(u, r);
    }),
    ...posters.map((u) => async () => { if (await ic.match(u)) return; const r = await fetch(u); if (r.ok) await ic.put(u, r); }),
  ];
  const total = jobs.length;
  let done = 0, failed = 0;
  const run = async (list: (() => Promise<void>)[], lanes: number) => {
    const q = [...list];
    await Promise.all(Array.from({ length: lanes }, async () => {
      for (let job = q.shift(); job; job = q.shift()) {
        try { await job(); } catch { failed++; }
        onStep(++done, total + assets.size);
      }
    }));
  };
  const lanes = scope === "mine" ? 2 : 4; // the automatic save stays out of the way
  await run(jobs, lanes);
  await run([...assets].map((u) => async () => { if (await caches.match(u)) return; const r = await fetch(u); if (r.ok) await oc.put(u, r); }), lanes);
  if (failed > total / 10) throw new Error("Too many pages didn’t download. Try again on a better connection.");
  return films.length;
}

/** Save for offline, shared by Profile and the Schedule page: one saved copy, one state, in step across both. */
export function useOfflineSave() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [prog, setProg] = useState<[number, number] | null>(null);
  const [can, setCan] = useState(true);
  useEffect(() => {
    setSaved(readSaved()); setCan(typeof caches !== "undefined");
    const on = () => setSaved(readSaved());
    window.addEventListener(SAVED_EVENT, on);
    return () => window.removeEventListener(SAVED_EVENT, on);
  }, []);
  const save = async (from: string) => {
    if (!navigator.onLine) return toast("You’re offline. Save when you have a connection.");
    setProg([0, 1]);
    try {
      const films = await saveForOffline("all", (d, t) => setProg([d, t]));
      const s: Saved = { at: Date.now(), films, build: process.env.NEXT_PUBLIC_BUILD };
      localStorage.setItem(SAVED_KEY, JSON.stringify(s));
      setSaved(s); window.dispatchEvent(new Event(SAVED_EVENT));
      track("offline", null, from);
      toast("Saved. The festival now opens without internet.");
    } catch (e) { toast((e as Error).message || "Couldn’t save. Try again on a better connection."); }
    finally { setProg(null); }
  };
  const stale = !!saved?.build && saved.build !== process.env.NEXT_PUBLIC_BUILD;
  const when = saved ? new Date(saved.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).replace(/\b(am|pm)\b/, (m) => m.toUpperCase()) : null;
  const pct = prog ? Math.round((prog[0] / Math.max(1, prog[1])) * 100) : null;
  return { saved, stale, when, pct, busy: !!prog, can, save };
}

/**
 * The quiet save: on an installed app, on Wi‑Fi, a while after it opens, the pages of the films on your list are
 * kept on the phone. At most every 6 hours, and again after an update. Phones that can't tell Wi‑Fi from mobile
 * data (iPhones) are left alone: they have the Save for offline button.
 */
function AutoSave() {
  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        if (typeof caches === "undefined" || !navigator.onLine) return;
        const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
        const c = (navigator as { connection?: { type?: string; saveData?: boolean } }).connection;
        if (!standalone || !c || c.saveData || (c.type !== "wifi" && c.type !== "ethernet")) return;
        if (!Object.keys(getState().list).length) return;
        const last = JSON.parse(localStorage.getItem(AUTO_KEY) || "null") as { at: number; build?: string } | null;
        if (last && Date.now() - last.at < 6 * 3600_000) return;
        const full = readSaved();
        if (full && full.build === process.env.NEXT_PUBLIC_BUILD && last?.build === process.env.NEXT_PUBLIC_BUILD) return;
        const n = await saveForOffline("mine", () => {});
        localStorage.setItem(AUTO_KEY, JSON.stringify({ at: Date.now(), build: process.env.NEXT_PUBLIC_BUILD, films: n }));
        track("offline", null, "auto", n);
      } catch {}
    }, 20_000);
    return () => clearTimeout(t);
  }, []);
  return null;
}

export function OfflineSave() {
  const o = useOfflineSave();
  if (!o.can) return null;
  return (
    <>
      <h2 className="group-title" id="offline">Offline</h2>
      <div className="group">
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={() => o.save("profile")} disabled={o.busy}>
          <div className="main">
            <b>{o.busy ? `Saving… ${o.pct}%` : o.saved ? (o.stale ? "Update the saved copy" : "Saved for offline") : "Save for offline"}</b>
            <small>
              {o.busy ? "Keep this screen open. It takes a minute on good Wi‑Fi."
                : o.saved ? `${o.saved.films} films, the schedule and posters, saved ${o.when}.${o.stale ? " The app has changed since: update to get the latest schedule." : " Tap to refresh it."}`
                : "Keeps the schedule, every film and its poster on this phone (about 10 MB), so they open in a crowd or with no signal. Best done on Wi‑Fi."}
            </small>
          </div>
        </button>
      </div>
    </>
  );
}
