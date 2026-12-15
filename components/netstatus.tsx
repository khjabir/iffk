"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { FILMS, SCHEDULED_SLUGS } from "@/lib/data";
import { toast } from "./ui";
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
  const here = path + (params?.toString() ? `?${params}` : "");
  const shown = useRef(here); // the page on screen
  const target = useRef<string | null>(null);
  const startedAt = useRef(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [saved, setSaved] = useState<Saved | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };

  const norm = (u: URL) => {
    const p = u.pathname.endsWith("/") ? u.pathname : u.pathname + "/";
    return p + u.search;
  };
  const start = (to: string) => {
    if (to === norm(new URL(shown.current, location.origin))) return;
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
    const onPop = () => setTimeout(() => { const to = norm(new URL(location.href)); if (to !== norm(new URL(shown.current, location.origin))) start(to); }, 0);
    const off = () => toast("You’re offline. Your lists and plan still work.");
    const on = () => { toast("Back online"); setPhase((p) => (p === "offline" ? "idle" : p)); };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => { document.removeEventListener("click", onClick, true); window.removeEventListener("popstate", onPop); window.removeEventListener("offline", off); window.removeEventListener("online", on); clear(); };
  }, []);

  const dismiss = () => { clear(); setPhase("idle"); };
  const retry = () => { if (target.current) { track("net", null, "retry"); location.assign(target.current); } };
  const tip = saved
    ? <p>You saved the festival for offline, so films and the schedule open from your phone even when the network can’t.</p>
    : <p>Tip: on good Wi‑Fi, tap <Link href="/profile/#offline" onClick={dismiss}>Save for offline</Link> in Profile. The schedule, every film and its poster then open straight from your phone, with or without signal.</p>;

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
  return <Suspense fallback={null}><Progress /></Suspense>;
}

/* ---------- save for offline ---------- */

const PAGES = "iffk-pages-v1", IMG = "iffk-img-v1", OFFLINE = "iffk-offline-v1";
const CORE = ["/", "/films/", "/schedule/", "/search/", "/browse/", "/list/", "/taste/", "/trending/", "/gems/", "/profile/"];

/** Fetches every page of the festival and the small posters into the phone's cache, a few at a time. */
async function saveAll(onStep: (done: number, total: number) => void) {
  const films = FILMS.filter((f) => SCHEDULED_SLUGS.size === 0 || SCHEDULED_SLUGS.has(f.s));
  const pages = [...CORE, ...films.map((f) => `/film/${f.s}/`)];
  const posters = films.map((f) => f.p).filter((p): p is string => !!p && p.startsWith("/"));
  const [pc, ic, oc] = await Promise.all([caches.open(PAGES), caches.open(IMG), caches.open(OFFLINE)]);
  const assets = new Set<string>();
  const jobs: (() => Promise<void>)[] = [
    ...pages.map((u, i) => async () => {
      const r = await fetch(u, { credentials: "same-origin" });
      if (!r.ok) return;
      // the scripts and styles a page needs to come alive: same for every film, so read them from the first few
      if (i < CORE.length + 1) { const html = await r.clone().text(); for (const m of html.matchAll(/["'](\/_next\/static\/[^"'?#\s]+)/g)) assets.add(m[1]); }
      await pc.put(u, r);
    }),
    ...posters.map((u) => async () => { if (await ic.match(u)) return; const r = await fetch(u); if (r.ok) await ic.put(u, r); }),
  ];
  const total = jobs.length;
  let done = 0, failed = 0;
  const run = async (list: (() => Promise<void>)[]) => {
    const q = [...list];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let job = q.shift(); job; job = q.shift()) {
        try { await job(); } catch { failed++; }
        onStep(++done, total + assets.size);
      }
    }));
  };
  await run(jobs);
  await run([...assets].map((u) => async () => { if (await caches.match(u)) return; const r = await fetch(u); if (r.ok) await oc.put(u, r); }));
  if (failed > total / 10) throw new Error("Too many pages didn’t download. Try again on a better connection.");
  const s: Saved = { at: Date.now(), films: films.length, build: process.env.NEXT_PUBLIC_BUILD };
  localStorage.setItem(SAVED_KEY, JSON.stringify(s));
  return s;
}

export function OfflineSave() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [prog, setProg] = useState<[number, number] | null>(null);
  const [can, setCan] = useState(true);
  useEffect(() => { setSaved(readSaved()); setCan(typeof caches !== "undefined"); }, []);
  const go = async () => {
    if (!navigator.onLine) return toast("You’re offline. Save when you have a connection.");
    setProg([0, 1]);
    try { setSaved(await saveAll((d, t) => setProg([d, t]))); track("offline", null, "profile"); toast("Saved. The festival now opens without internet."); }
    catch (e) { toast((e as Error).message || "Couldn’t save. Try again on a better connection."); }
    finally { setProg(null); }
  };
  if (!can) return null;
  const stale = saved && saved.build && saved.build !== process.env.NEXT_PUBLIC_BUILD;
  const when = saved && new Date(saved.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
  return (
    <>
      <h2 className="group-title" id="offline">Offline</h2>
      <div className="group">
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={go} disabled={!!prog}>
          <div className="main">
            <b>{prog ? `Saving… ${Math.round((prog[0] / Math.max(1, prog[1])) * 100)}%` : saved ? (stale ? "Update the saved copy" : "Saved for offline") : "Save for offline"}</b>
            <small>
              {prog ? "Keep this screen open. It takes a minute on good Wi‑Fi."
                : saved ? `${saved.films} films, the schedule and posters, saved ${when}.${stale ? " The app has changed since: update to get the latest schedule." : " Tap to refresh it."}`
                : "Keeps the schedule, every film and its poster on this phone (about 10 MB), so they open in a crowd or with no signal. Best done on Wi‑Fi."}
            </small>
          </div>
        </button>
      </div>
    </>
  );
}
