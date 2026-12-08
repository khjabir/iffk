"use client";
import { useRef, useState } from "react";
import { FILMS, fmtRuntime } from "@/lib/data";
import { Row, toast } from "@/components/ui";
import { actions, useStore, orphans, type Pick } from "@/lib/store";
import Link from "next/link";
import { PickIcon } from "@/components/icons";
import { StarPicker, rateFeedback } from "@/components/rate";
import { analyticsOff, setAnalyticsOff } from "@/lib/track";
import { useEffect } from "react";
import { ReviewerProfile } from "@/components/profile";

const TABS: { key: Pick; label: string; empty: string }[] = [
  { key: "must", label: "Must see", empty: "Films you won’t miss. Open any film and tap Must see on its ticket." },
  { key: "maybe", label: "Maybe", empty: "Films you’d catch if the timing works." },
  { key: "seen", label: "Seen", empty: "Mark films as seen to rate them and keep notes." },
];

export default function MyFestival() {
  const list = useStore((s) => s.list);
  const gone = orphans({ v: 1, list, recent: [] });
  const [tab, setTab] = useState<Pick>("must");
  const file = useRef<HTMLInputElement>(null);
  const films = FILMS.filter((f) => list[f.s]?.pick === tab).sort((a, b) => (list[b.s].added ?? 0) - (list[a.s].added ?? 0));
  const counts = Object.fromEntries(TABS.map((t) => [t.key, FILMS.filter((f) => list[f.s]?.pick === t.key).length]));
  const notInterested = FILMS.filter((f) => list[f.s]?.pick === "skip");
  const learning = useStore((s) => s.taste?.learn !== false);
  const [shareUsage, setShareUsage] = useState(true);
  useEffect(() => setShareUsage(!analyticsOff()), []);
  const [showSkip, setShowSkip] = useState(false);
  const minutes = films.reduce((n, f) => n + (f.rt ?? 0), 0);
  const unknown = films.filter((f) => !f.rt).length;

  const exportList = async () => {
    const text = actions.exportJson();
    const blob = new Blob([text], { type: "application/json" });
    const fileObj = new File([blob], "iffk-2026-my-festival.json", { type: "application/json" });
    if (navigator.canShare?.({ files: [fileObj] })) {
      try { await navigator.share({ files: [fileObj], title: "My IFFK 2026 list" }); return; } catch {}
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "iffk-2026-my-festival.json";
    a.click();
  };
  const shareText = async () => {
    const lines = TABS.filter((t) => t.key !== "seen").flatMap((t) => {
      const fs = FILMS.filter((f) => list[f.s]?.pick === t.key);
      return fs.length ? [`${t.label}:`, ...fs.map((f) => `• ${f.t}${f.y ? ` (${f.y})` : ""} — ${f.sec}`), ""] : [];
    });
    const text = `My IFFK 2026 list\n\n${lines.join("\n")}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch {} }
    await navigator.clipboard.writeText(text);
    toast("List copied");
  };
  const importList = async (f: File) => {
    try { const n = actions.importJson(await f.text()); toast(n ? `Added ${n} films from the backup` : "Backup merged. Nothing new to add"); }
    catch (e) { toast((e as Error).message || "Could not read that file"); }
  };

  return (
    <main>
      <div className="largetitle" style={{ paddingTop: "calc(var(--safe-top) + 26px)" }}>
        <h1>My festival</h1>
        <p>{counts.must} must see, {counts.maybe} maybe, {counts.seen} seen. Saved on this device.</p>
      </div>
      <div className="seg ui" role="group" aria-label="List">
        {TABS.map((t) => (
          <button key={t.key} aria-pressed={tab === t.key} onClick={() => setTab(t.key)} className={`segpick ${t.key}`}><PickIcon pick={t.key} size={13} />{t.label}{counts[t.key] ? ` ${counts[t.key]}` : ""}</button>
        ))}
      </div>
      {films.length > 0 && (
        <p className="note" style={{ padding: "12px var(--pad) 0" }}>
          {films.length} {films.length === 1 ? "film" : "films"}, about {fmtRuntime(minutes) ?? "0m"} of cinema{unknown ? ` (running time unknown for ${unknown})` : ""}.
        </p>
      )}
      <div className="rows">
        {films.map((f) => (
          <div key={f.s} className={tab === "seen" ? "seenitem" : undefined}>
            <Row f={f} />
            {tab === "seen" && (
              <div className="seenrate">
                <StarPicker value={list[f.s]?.stars} size={22} onChange={(n) => { actions.setStars(f.s, n); toast(rateFeedback(n, learning)); }} />
              </div>
            )}
          </div>
        ))}
      </div>
      {!films.length && (
        <div className="empty">
          <h2>{TABS.find((t) => t.key === tab)!.label} is empty</h2>
          <p>{TABS.find((t) => t.key === tab)!.empty}</p>
          <Link href="/" className="btn primary press">Explore the programme</Link>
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
              <div className="main"><Link href={`/film/${f.s}/`} prefetch={false}><b>{f.t}</b><small>{[f.y, f.c[0], f.sec].filter(Boolean).join(", ")}</small></Link></div>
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
              <div className="main"><b>{g.t ?? g.slug}</b><small>{g.pick === "must" ? "Must see" : g.pick === "maybe" ? "Maybe" : g.pick === "skip" ? "Not interested" : "Seen"}{g.stars ? `, ${"★".repeat(g.stars)}` : ""}</small></div>
              <button className="linkbtn press" onClick={() => actions.removeOrphan(g.slug)}>Remove</button>
            </div>
          ))}
        </div>
      )}
      <ReviewerProfile />
      <h2 className="group-title">Your list</h2>
      <div className="group">
        <Link href="/taste/" className="cell press" prefetch={false}>
          <div className="main"><b>Your taste</b><small>Languages, genres, directors and more, for match scores</small></div>
          <svg viewBox="0 0 24 24" className="chev" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 6 6 6-6 6" /></svg>
        </Link>
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={shareText}>
          <div className="main"><b>Share as text</b><small>Send your shortlist to friends</small></div>
        </button>
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={exportList}>
          <div className="main"><b>Back up list</b><small>Save a file you can import on another phone</small></div>
        </button>
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={() => file.current?.click()}>
          <div className="main"><b>Import list</b><small>Merge a backup file into this device</small></div>
        </button>
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} role="switch" aria-checked={shareUsage}
          onClick={() => { setAnalyticsOff(shareUsage); setShareUsage(!shareUsage); toast(shareUsage ? "Usage sharing off" : "Usage sharing on"); }}>
          <div className="main"><b>Share anonymous usage</b><small>Counts which films are opened, shortlisted and rated, to show what the festival audience likes. No name or account.</small></div>
          <span className="switch" aria-checked={shareUsage} />
        </button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importList(e.target.files[0])} />
      </div>
    </main>
  );
}
