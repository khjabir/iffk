"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SCHEDULE, BY_SLUG, FILMS, fmtRuntime, origTitle } from "@/lib/data";
import { actions, useStore } from "@/lib/store";
import { track } from "@/lib/track";
import { Poster, toast } from "@/components/ui";
import type { Screening } from "@/lib/types";

const sid = (s: Screening) => s.id ?? `${s.slug}@${s.start}@${s.venue}`;
const dayKey = (iso: string) => iso.slice(0, 10);
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const dayLabel = (d: string) => new Date(d + "T12:00:00+05:30").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const endOf = (s: Screening) => s.end ? new Date(s.end).getTime() : new Date(s.start).getTime() + ((BY_SLUG[s.slug]?.rt ?? 120) + 15) * 60000;

function OfflineCard() {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [prog, setProg] = useState(0);
  const [installable, setInstallable] = useState<null | { prompt: () => void }>(null);
  const [standalone, setStandalone] = useState(false);
  useEffect(() => {
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
    const h = (e: Event) => { e.preventDefault(); setInstallable(e as unknown as { prompt: () => void }); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);
  const saveAll = async () => {
    setState("busy");
    const urls = ["/", "/browse/", "/search/", "/list/", "/schedule/", "/films/", "/taste/", "/taste.json", "/search-extra.json", ...FILMS.map((f) => `/film/${f.s}/`)];
    const cache = await caches.open("iffk-pages-v1");
    let n = 0;
    for (let i = 0; i < urls.length; i += 6) {
      await Promise.all(urls.slice(i, i + 6).map(async (u) => { try { const r = await fetch(u); if (r.ok) await cache.put(u, r); } catch {} }));
      n = Math.min(urls.length, i + 6);
      setProg(Math.round((n / urls.length) * 100));
    }
    const imgs = await caches.open("iffk-img-v1");
    const posters = FILMS.map((f) => f.p).filter(Boolean) as string[];
    for (let i = 0; i < posters.length; i += 8) {
      await Promise.all(posters.slice(i, i + 8).map(async (u) => { try { if (!(await imgs.match(u))) { const r = await fetch(u, u.startsWith("/") ? {} : { mode: "no-cors" }); await imgs.put(u, r); } } catch {} }));
    }
    setState("done");
    track("offline");
    toast("Programme saved for offline use");
  };
  return (
    <>
      <div className="notice">
        <h2>Use it without signal</h2>
        <p>Theatre halls often have no network. Save every film page and poster to this phone now.</p>
        <div style={{ marginTop: 12 }}>
          {state === "done" ? <p style={{ color: "var(--leaf)", fontWeight: 600 }}>Saved. The whole programme works offline.</p> :
            <button className="btn primary press" disabled={state === "busy"} onClick={saveAll}>{state === "busy" ? `Saving… ${prog}%` : "Save programme offline"}</button>}
        </div>
      </div>
      {!standalone && (
        <div className="notice">
          <h2>Add to your home screen</h2>
          {installable ? (
            <><p>Install it like an app, with its own icon and full screen.</p><button className="btn quiet press" style={{ marginTop: 12 }} onClick={() => { installable.prompt(); track("install"); }}>Install app</button></>
          ) : (
            <p>On iPhone, tap Share in Safari, then Add to Home Screen. On Android, open the Chrome menu and tap Install app.</p>
          )}
        </div>
      )}
    </>
  );
}

export default function SchedulePage() {
  const list = useStore((s) => s.list);
  const [mineOnly, setMineOnly] = useState(true);
  const screenings = useMemo(() => [...SCHEDULE.screenings].sort((a, b) => a.start.localeCompare(b.start)), []);
  const days = [...new Set(screenings.map((s) => dayKey(s.start)))];
  const [day, setDay] = useState(days[0]);

  if (!SCHEDULE.published || !screenings.length) {
    const must = FILMS.filter((f) => list[f.s]?.pick === "must");
    return (
      <main>
        <div className="largetitle" style={{ paddingTop: "calc(var(--safe-top) + 26px)" }}>
          <h1>Schedule</h1>
          <p>Screening times are not out yet.</p>
        </div>
        <div className="notice">
          <h2>Shortlist now, slot later</h2>
          <p>When IFFK publishes the schedule, every screening of the films on your list will show here by day and venue, with clashes flagged.{must.length ? ` You have ${must.length} must-see ${must.length === 1 ? "film" : "films"} ready.` : ""}</p>
          <Link href={must.length ? "/list/" : "/"} className="btn quiet press" style={{ marginTop: 12 }}>{must.length ? "Review my list" : "Start a shortlist"}</Link>
        </div>
        <OfflineCard />
      </main>
    );
  }

  const chosen = new Set(Object.values(list).map((e) => e.screening).filter(Boolean));
  const allIds = new Set(screenings.map(sid));
  // a screening you picked that no longer exists: IFFK moved or cancelled it
  const moved = Object.entries(list).filter(([, e]) => e.screening && !allIds.has(e.screening)).map(([slug]) => slug);
  const chosenScreenings = screenings.filter((s) => chosen.has(sid(s)));
  const clashes = (s: Screening) => chosenScreenings.filter((c) => sid(c) !== sid(s) && new Date(c.start).getTime() < endOf(s) && endOf(c) > new Date(s.start).getTime());
  const shown = screenings.filter((s) => dayKey(s.start) === day && (!mineOnly || (list[s.slug] && list[s.slug].pick !== "skip")));

  return (
    <main>
      <div className="largetitle" style={{ paddingTop: "calc(var(--safe-top) + 26px)" }}>
        <h1>Schedule</h1>
        <p>{screenings.length} screenings over {days.length} days.</p>
      </div>
      {moved.length > 0 && (
        <div className="notice" style={{ borderLeft: "3px solid var(--kumkum)" }}>
          <h2>Screening times changed</h2>
          <p>IFFK changed the schedule for {moved.map((s) => BY_SLUG[s]?.t ?? s).join(", ")}. Your picks are kept; choose a new screening below.</p>
          <div className="chips" style={{ padding: 0, marginTop: 10, flexWrap: "wrap" }}>
            {moved.map((s) => <button key={s} className="chip press" onClick={() => { actions.setScreening(s, undefined); setMineOnly(true); }}>Clear old time for {BY_SLUG[s]?.t ?? s}</button>)}
          </div>
        </div>
      )}
      <div className="chips ui" style={{ marginTop: 12 }}>
        {days.map((d) => <button key={d} className={`chip press ${d === day ? "on" : ""}`} onClick={() => setDay(d)}>{dayLabel(d)}</button>)}
      </div>
      <div className="seg ui" style={{ marginTop: 12 }}>
        <button aria-pressed={mineOnly} onClick={() => setMineOnly(true)}>My films</button>
        <button aria-pressed={!mineOnly} onClick={() => setMineOnly(false)}>Everything</button>
      </div>
      <div style={{ marginTop: 8 }}>
        {shown.map((s) => {
          const f = BY_SLUG[s.slug];
          if (!f) return null;
          const on = list[s.slug]?.screening === sid(s);
          const cl = on ? clashes(s) : [];
          return (
            <div key={sid(s)} className="slot">
              <div><div className="time">{time(s.start)}</div><small className="note">{fmtRuntime(f.rt)}</small></div>
              <div style={{ display: "grid", gridTemplateColumns: "44px 1fr auto", gap: 10, alignItems: "center" }}>
                <Link href={`/film/${f.s}/`} prefetch={false}><Poster f={f} width={44} /></Link>
                <Link href={`/film/${f.s}/`} prefetch={false}>
                  <b style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: 16 }}>{f.t}</b>
                  {origTitle(f) && <small className="origline">{origTitle(f)}</small>}
                  <small style={{ display: "block", color: "var(--kasavu-dim)" }}>{s.venue}{s.note ? `, ${s.note}` : ""}</small>
                  {cl.length > 0 && <span className="clash">Clashes with {cl.map((c) => BY_SLUG[c.slug]?.t).join(", ")}</span>}
                </Link>
                <button className={`chip press ${on ? "on" : ""}`} onClick={() => actions.setScreening(s.slug, on ? undefined : sid(s))}>{on ? "Going" : "Go"}</button>
              </div>
            </div>
          );
        })}
        {!shown.length && <div className="empty"><p>{mineOnly ? "None of your films screen this day." : "No screenings this day."}</p></div>}
      </div>
      <OfflineCard />
    </main>
  );
}
