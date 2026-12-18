"use client";
import { fmtStars } from "@/lib/stars";
import { useEffect, useState } from "react";
import { BY_ID, cancelledOf, dayLabel, festDay, screeningsOf, timeLabel } from "@/lib/schedule";
import { BY_SLUG, FILMS, SCHEDULE, fmtRuntime, origTitle } from "@/lib/data";
import { Row, toast } from "@/components/ui";
import { actions, useStore, orphans, type Pick } from "@/lib/store";
import Link from "next/link";
import { PickIcon } from "@/components/icons";
import { StarPicker, rateFeedback } from "@/components/rate";
import { HeaderActions } from "@/components/likes";
import { GoingIcon, GoingView, useGoing } from "@/components/going";
import type { Screening } from "@/lib/types";
import dynamic from "next/dynamic";
const ExportSeen = dynamic(() => import("@/components/exportseen").then((m) => m.ExportSeen), { ssr: false });

const TABS: { key: Pick; label: string; empty: string }[] = [
  { key: "must", label: "Must see", empty: "Films you won’t miss. Open any film and tap Must see on its ticket." },
  { key: "maybe", label: "Maybe", empty: "Films you’d catch if the timing works." },
  { key: "seen", label: "Seen", empty: "Mark films as seen to rate them and keep notes." },
];

type View = Pick | "rated" | "going";

/**
 * Under a shortlisted film: the screening you're going to, or what's still left to choose from.
 * Only screenings that haven't started count, so a film whose shows are over says so instead of "pick one".
 */
function PlanLine({ slug, chosen }: { slug: string; chosen?: string }) {
  const [now, setNow] = useState(0); // set after load: the page is prerendered, so "now" can't be part of the first render
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const s = chosen ? BY_ID[chosen] : undefined;
  const all = screeningsOf(slug);
  const left = now ? all.filter((o) => Date.parse(o.start) > now) : all;
  const at = (o: Screening) => `${dayLabel(festDay(o.start))}, ${timeLabel(o.start)}, ${o.venue}`;
  const href = `/film/${slug}/`;
  if (s && (!now || Date.parse(s.start) > now)) return <Link href={href} className="planline going" prefetch={false}>Going: {at(s)}</Link>;
  if (!all.length) return <Link href={href} className={`planline${cancelledOf(slug).length ? " over" : ""}`} prefetch={false}>{cancelledOf(slug).length ? "Its screening was cancelled" : "No screenings announced yet"}</Link>;
  const passed = s ? `Your screening (${at(s)}) has passed. ` : "";
  if (!left.length) return <Link href={href} className="planline over" prefetch={false}>{passed}{all.length === 1 ? "Its only screening is over" : `All ${all.length} screenings are over`}</Link>;
  if (left.length === 1) return <Link href={href} className="planline last" prefetch={false}>{passed}{all.length === 1 ? "Only screening" : "Last chance"}: {at(left[0])}</Link>;
  const gone = all.length - left.length;
  return <Link href={href} className="planline" prefetch={false}>{passed}{gone ? `${left.length} screenings left` : `${left.length} screenings`}. Pick one</Link>;
}
const VIEWS: View[] = ["going", "must", "maybe", "seen", "rated"];

export default function MyFestival() {
  const list = useStore((s) => s.list);
  const gone = orphans({ v: 1, list, recent: [] });
  const signedIn = useStore((s) => !!s.me?.account);
  // which list is open: ?show=going|must|maybe|seen|rated (the profile links here), kept in the address so Back returns to it.
  // Without it: My plan once you've picked screenings, otherwise Must see.
  const [tab, setTabState] = useState<View>("must");
  useEffect(() => {
    const v = new URLSearchParams(location.search).get("show");
    if (v && VIEWS.includes(v as View)) setTabState(v as View);
    else if (SCHEDULE.published && Object.entries(actions.cloudDoc().list as Record<string, { screening?: string; pick?: string }>).some(([slug, e]) => e.screening && e.pick !== "skip" && BY_ID[e.screening] && BY_SLUG[slug])) setTabState("going");
  }, []);
  const setTab = (v: View) => {
    setTabState(v);
    try { history.replaceState(history.state, "", `/list/?show=${v}`); } catch {}
  };
  const rated = tab === "rated";
  const goingTab = tab === "going";
  const goingN = useGoing().length;
  const films = rated
    ? FILMS.filter((f) => list[f.s]?.stars).sort((a, b) => (list[b.s].stars ?? 0) - (list[a.s].stars ?? 0) || (list[b.s].u ?? list[b.s].added ?? 0) - (list[a.s].u ?? list[a.s].added ?? 0))
    : goingTab ? []
    : FILMS.filter((f) => list[f.s]?.pick === tab).sort((a, b) => (list[b.s].added ?? 0) - (list[a.s].added ?? 0));
  const counts = Object.fromEntries(TABS.map((t) => [t.key, FILMS.filter((f) => list[f.s]?.pick === t.key).length]));
  const notInterested = FILMS.filter((f) => list[f.s]?.pick === "skip");
  const learning = useStore((s) => s.taste?.learn !== false);
  const [showSkip, setShowSkip] = useState(false);
  const [exporting, setExporting] = useState(false);
  const minutes = films.reduce((n, f) => n + (f.rt ?? 0), 0);
  const unknown = films.filter((f) => !f.rt).length;

  const shareText = async () => {
    const lines = TABS.filter((t) => t.key !== "seen").flatMap((t) => {
      const fs = FILMS.filter((f) => list[f.s]?.pick === t.key);
      return fs.length ? [`${t.label}:`, ...fs.map((f) => `• ${f.t}${f.y ? ` (${f.y})` : ""} — ${f.sec}\n  ${location.origin}/film/${f.s}/`), ""] : [];
    });
    const text = `My IFFK 2026 list\n\n${lines.join("\n")}\nMade with ${location.origin}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch {} }
    await navigator.clipboard.writeText(text);
    toast("List copied");
  };

  return (
    <main>
      <div className="largetitle with-avatar" style={{ paddingTop: "calc(var(--safe-top) + 26px)" }}>
        <HeaderActions />
        <h1>My festival</h1>
        <p>{counts.must} must see, {counts.maybe} maybe{SCHEDULE.published ? `, ${goingN} ${goingN === 1 ? "screening" : "screenings"} in your plan` : ""}, {counts.seen} seen. {signedIn ? "Synced with your Google account." : "Saved on this device."}</p>
      </div>
      <div className={`seg ui${SCHEDULE.published ? " seg4" : ""}`} role="group" aria-label="List">
        {/* My plan (your screenings, day by day) comes first */}
        {SCHEDULE.published && <button key="going" aria-pressed={goingTab} onClick={() => setTab("going")} className="segpick going"><GoingIcon size={13} />My plan{goingN ? ` ${goingN}` : ""}</button>}
        {TABS.map((t) => <button key={t.key} aria-pressed={tab === t.key} onClick={() => setTab(t.key)} className={`segpick ${t.key}`}><PickIcon pick={t.key} size={13} />{t.label}{counts[t.key] ? ` ${counts[t.key]}` : ""}</button>)}
      </div>
      {rated && (
        <div className="ratedhead">
          <div><b>Your ratings</b><small>{films.length ? `${films.length} ${films.length === 1 ? "film" : "films"} you rated, highest first` : "Nothing rated yet"}</small></div>
          <button className="linkbtn press" onClick={() => setTab("seen")}>Show seen list</button>
        </div>
      )}
      {goingTab && <GoingView />}
      {films.length > 0 && !rated && (
        <div className={tab === "seen" ? "seenhead" : undefined}>
          <p className="note" style={{ padding: "12px var(--pad) 0" }}>
            {films.length} {films.length === 1 ? "film" : "films"}, about {fmtRuntime(minutes) ?? "0m"} of cinema{unknown ? ` (running time unknown for ${unknown})` : ""}.
          </p>
          {tab === "seen" && (
            <button className="linkbtn press seen-export" onClick={() => setExporting(true)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" /></svg>
              Download list
            </button>
          )}
        </div>
      )}
      {exporting && <ExportSeen open onClose={() => setExporting(false)} />}
      <div className="rows">
        {films.map((f) => (
          <div key={f.s} className={tab === "seen" || rated ? "seenitem" : (tab === "must" || tab === "maybe") && SCHEDULE.published ? "planitem" : undefined}>
            <Row f={f} />
            {(tab === "must" || tab === "maybe") && SCHEDULE.published && <PlanLine slug={f.s} chosen={list[f.s]?.screening} />}
            {(tab === "seen" || rated) && (
              <div className="seenrate">
                <StarPicker value={list[f.s]?.stars} size={22} onChange={(n) => { actions.setStars(f.s, n); toast(rateFeedback(n, learning)); }} />
              </div>
            )}
          </div>
        ))}
      </div>
      {!films.length && !goingTab && (
        <div className="empty">
          <h2>{rated ? "No ratings yet" : `${TABS.find((t) => t.key === tab)!.label} is empty`}</h2>
          <p>{rated ? "Mark a film as seen and give it stars. Your ratings also improve your match scores." : TABS.find((t) => t.key === tab)!.empty}</p>
          <Link prefetch={false} href="/" className="btn primary press">Explore the programme</Link>
        </div>
      )}
      {notInterested.length > 0 && (
        <section className="notice">
          <button className="press" style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between", textAlign: "left" }} onClick={() => setShowSkip(!showSkip)} aria-expanded={showSkip}>
            <span className="withlogo"><PickIcon pick="skip" size={18} /><b style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: 19 }}>Not interested</b></span>
            <span className="linkbtn">{showSkip ? "Hide" : `Show ${notInterested.length}`}</span>
          </button>
          <p style={{ marginTop: 6 }}>Greyed out everywhere. Undo to bring a film back.</p>
          {showSkip && notInterested.map((f) => (
            <div key={f.s} className="cell" style={{ padding: "10px 0" }}>
              <div className="main"><Link href={`/film/${f.s}/`} prefetch={false}><b>{f.t}</b>{origTitle(f) && <small className="origline">{origTitle(f)}</small>}<small>{[f.y, f.c[0], f.sec].filter(Boolean).join(", ")}</small></Link></div>
              <button className="linkbtn press" onClick={() => actions.setPick(f.s, null)}>Undo</button>
            </div>
          ))}
        </section>
      )}
      {gone.length > 0 && (
        <div className="notice">
          <h2>No longer in the programme</h2>
          <p>IFFK removed {gone.length === 1 ? "this film" : "these films"} after you saved {gone.length === 1 ? "it" : "them"}. Your pick is kept here until you remove it.</p>
          {gone.map((g) => (
            <div key={g.slug} className="cell" style={{ padding: "10px 0" }}>
              <div className="main"><b>{g.t ?? g.slug}</b><small>{g.pick === "must" ? "Must see" : g.pick === "maybe" ? "Maybe" : g.pick === "skip" ? "Not interested" : "Seen"}{g.stars ? `, ${fmtStars(g.stars)}★` : ""}</small></div>
              <button className="linkbtn press" onClick={() => actions.removeOrphan(g.slug)}>Remove</button>
            </div>
          ))}
        </div>
      )}
      <h2 className="group-title">More</h2>
      <div className="group">
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={shareText}>
          <div className="main"><b>Share as text</b><small>Send your shortlist to friends</small></div>
        </button>
        <Link href="/profile/" className="cell press" prefetch={false}>
          <div className="main"><b>Profile and settings</b><small>Your reviews, reviewer name, taste, backup and privacy</small></div>
          <svg viewBox="0 0 24 24" className="chev" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 6 6 6-6 6" /></svg>
        </Link>
      </div>
    </main>
  );
}
