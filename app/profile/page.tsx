"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TopBar, toast } from "@/components/ui";
import { actions, useStore } from "@/lib/store";
import { analyticsOff, setAnalyticsOff } from "@/lib/track";
import { MyReviews, ReviewerSection, useReviewerBackend } from "@/components/profile";

const Chev = () => <svg viewBox="0 0 24 24" className="chev" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 6 6 6-6 6" /></svg>;

export default function Profile() {
  const list = useStore((s) => s.list);
  const me = useStore((s) => s.me);
  const tasteSet = useStore((s) => !!s.taste && Object.values(s.taste.love ?? {}).some((v) => (v as string[] | undefined)?.length));
  const backend = useReviewerBackend();
  const [shareUsage, setShareUsage] = useState(true);
  useEffect(() => setShareUsage(!analyticsOff()), []);
  const file = useRef<HTMLInputElement>(null);

  const entries = Object.values(list);
  const stats = [
    { label: "Shortlisted", n: entries.filter((e) => e.pick === "must" || e.pick === "maybe").length, href: "/list/" },
    { label: "Seen", n: entries.filter((e) => e.pick === "seen").length, href: "/list/" },
    { label: "Rated", n: entries.filter((e) => e.stars).length, href: "/list/" },
    { label: "Reviews", n: Object.keys(me?.reviews ?? {}).length, href: "#reviews" },
  ];
  const name = me?.name ?? me?.account?.name ?? null;

  const exportList = async () => {
    const text = actions.exportJson();
    const blob = new Blob([text], { type: "application/json" });
    const fileObj = new File([blob], "iffk-2026-my-festival.json", { type: "application/json" });
    if (navigator.canShare?.({ files: [fileObj] })) { try { await navigator.share({ files: [fileObj], title: "My IFFK 2026 list" }); return; } catch {} }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "iffk-2026-my-festival.json";
    a.click();
  };
  const importList = async (f: File) => {
    try { const n = actions.importJson(await f.text()); toast(n ? `Added ${n} films from the backup` : "Backup merged. Nothing new to add"); }
    catch (e) { toast((e as Error).message || "Could not read that file"); }
  };

  return (
    <main>
      <TopBar title="Profile" />
      <section className="profile-hero">
        <div className="avatar-lg" aria-hidden>{name ? name.trim()[0]?.toUpperCase() : "★"}</div>
        <div>
          <h1>{name ?? "Your festival"}</h1>
          <p>{me?.account?.email ? `Signed in with Google as ${me.account.email}` : backend?.google ? "Not signed in. Your lists are saved on this phone." : "Your lists are saved on this phone."}</p>
        </div>
      </section>
      <div className="profile-stats">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="press" prefetch={false}><b>{s.n}</b><span>{s.label}</span></Link>
        ))}
      </div>

      {backend?.on && <ReviewerSection google={backend.google} />}
      {backend?.on && <div id="reviews"><MyReviews /></div>}

      <h2 className="group-title">Preferences</h2>
      <div className="group">
        <Link href="/taste/" className="cell press" prefetch={false}>
          <div className="main"><b>Your taste</b><small>{tasteSet ? "Languages, genres, directors and more. Used for your match scores." : "Not set yet. Pick what you like to get a match score on every film."}</small></div>
          <Chev />
        </Link>
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} role="switch" aria-checked={shareUsage}
          onClick={() => { setAnalyticsOff(shareUsage); setShareUsage(!shareUsage); toast(shareUsage ? "Usage sharing off" : "Usage sharing on"); }}>
          <div className="main"><b>Share anonymous usage</b><small>Counts which films are opened, shortlisted and rated, to show what the festival audience likes. No name or account.</small></div>
          <span className="switch" aria-checked={shareUsage} />
        </button>
      </div>

      <h2 className="group-title">Your data</h2>
      <div className="group">
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={exportList}>
          <div className="main"><b>Back up list</b><small>Save a file with your lists, ratings, notes and taste, to import on another phone</small></div>
        </button>
        <button className="cell press" style={{ width: "100%", textAlign: "left" }} onClick={() => file.current?.click()}>
          <div className="main"><b>Import list</b><small>Merge a backup file into this phone. Nothing already here is overwritten.</small></div>
        </button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importList(e.target.files[0])} />
      </div>
      <p className="note" style={{ padding: "14px var(--pad) 28px" }}>Your lists, ratings and notes live on this phone. Public reviews are stored with the festival app so others can read them.</p>
    </main>
  );
}
