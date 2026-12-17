"use client";
import Link from "next/link";
import { MOVE_FROM } from "@/lib/move";
import { useEffect, useRef, useState } from "react";
import { TopBar, toast } from "@/components/ui";
import { FILMS } from "@/lib/data";
import { actions, useStore } from "@/lib/store";
import { TrustedReviewers } from "@/components/trusted";
import {
  MyReviews,
  ProfilePhoto,
  RENAME_EVENT,
  ReviewerSection,
  useReviewerBackend,
} from "@/components/profile";
import { Feedback } from "@/components/feedback";
import { NoteLink } from "@/components/devnote";
import { OfflineSave } from "@/components/netstatus";
import { VerifiedTick } from "@/components/verified";
import { analyticsOff, setAnalyticsOff } from "@/lib/track";

const Chev = () => (
  <svg
    viewBox="0 0 24 24"
    className="chev"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
  >
    <path d="m9 6 6 6-6 6" />
  </svg>
);

export default function Profile() {
  const list = useStore((s) => s.list);
  const me = useStore((s) => s.me);
  const tasteSet = useStore(
    (s) =>
      !!s.taste &&
      Object.values(s.taste.love ?? {}).some(
        (v) => (v as string[] | undefined)?.length,
      ),
  );
  const backend = useReviewerBackend();
  const file = useRef<HTMLInputElement>(null);
  const [sharing, setSharing] = useState<boolean | null>(null);
  useEffect(() => setSharing(!analyticsOff()), []);
  const toggleSharing = () => {
    const next = !sharing;
    setAnalyticsOff(!next);
    setSharing(next);
    toast(next ? "Usage sharing is on" : "Usage sharing is off on this device");
  };

  // same counting as My festival, so each number matches the list it opens
  const on = (p: string) => FILMS.filter((f) => list[f.s]?.pick === p).length;
  const must = on("must"),
    maybe = on("maybe");
  const stats = [
    {
      label: "Shortlisted",
      n: must + maybe,
      href: must || !maybe ? "/list/?show=must" : "/list/?show=maybe",
    },
    { label: "Seen", n: on("seen"), href: "/list/?show=seen" },
    {
      label: "Rated",
      n: FILMS.filter((f) => list[f.s]?.stars).length,
      href: "/list/?show=rated",
    },
    {
      label: "Reviews",
      n: Object.keys(me?.reviews ?? {}).length,
      href: backend?.on ? "#reviews" : null,
    },
  ];
  const name = me?.name ?? me?.account?.name ?? null;

  const exportList = async () => {
    const text = actions.exportJson();
    const blob = new Blob([text], { type: "application/json" });
    const fileObj = new File([blob], "iffk-2026-my-festival.json", {
      type: "application/json",
    });
    if (navigator.canShare?.({ files: [fileObj] })) {
      try {
        await navigator.share({ files: [fileObj], title: "My IFFK 2026 list" });
        return;
      } catch {}
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "iffk-2026-my-festival.json";
    a.click();
  };
  const importList = async (f: File) => {
    try {
      const n = actions.importJson(await f.text());
      toast(
        n
          ? `Added ${n} films from the backup`
          : "Backup merged. Nothing new to add",
      );
    } catch (e) {
      toast((e as Error).message || "Could not read that file");
    }
  };

  return (
    <main>
      <TopBar title="Profile" />
      <section className="profile-hero">
        <ProfilePhoto name={name} canUpload={!!me?.account && !!backend?.on} />
        <div>
          <h1 className="profile-name">
            {/* the last word, the tick and the pencil stay together, so the pencil never sits alone on a line */}
            {(() => {
              const words = (name ?? "Your festival").trim().split(/\s+/);
              const last = words.pop();
              return (
                <>
                  {words.length ? words.join(" ") + " " : ""}
                  <span className="nowrap">
                    {last}
                    {me?.account && <VerifiedTick size={20} label="Verified: signed in with Google" />}
                    {backend?.on && (
                      <button className="editname press" aria-label="Edit your name" onClick={() => window.dispatchEvent(new Event(RENAME_EVENT))}>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
                          <path d="m13.5 6.5 4 4" />
                        </svg>
                      </button>
                    )}
                  </span>
                </>
              );
            })()}
          </h1>
          <p>
            {me?.account?.email
              ? `Signed in as ${me.account.email}. Your lists sync across your devices.`
              : backend?.google
                ? "Not signed in. Your lists are saved on this device only."
                : "Your lists are saved on this device."}
          </p>
        </div>
      </section>
      <div className="profile-stats">
        {stats.map((s) =>
          s.href ? (
            <Link
              key={s.label}
              href={s.href}
              className="press"
              prefetch={false}
            >
              <b>{s.n}</b>
              <span>{s.label}</span>
            </Link>
          ) : (
            <div key={s.label}>
              <b>{s.n}</b>
              <span>{s.label}</span>
            </div>
          ),
        )}
      </div>

      <Link
        href="/taste/"
        className="tastecard press"
        prefetch={false}
        style={{ marginTop: 16 }}
      >
        <b>
          <svg
            className="spark"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden
          >
            <path d="M11 2.5c.4 4.6 2.4 6.6 7 7-4.6.4-6.6 2.4-7 7-.4-4.6-2.4-6.6-7-7 4.6-.4 6.6-2.4 7-7Z" />
            <path d="M18.5 13.5c.2 2.3 1.2 3.3 3.5 3.5-2.3.2-3.3 1.2-3.5 3.5-.2-2.3-1.2-3.3-3.5-3.5 2.3-.2 3.3-1.2 3.5-3.5Z" />
          </svg>
          Your taste
        </b>
        <span>
          {tasteSet
            ? "Languages, genres, directors and more. Used for your match scores."
            : "Not set yet. Tell us what you like and every film gets a match score."}
        </span>
        <em>
          {tasteSet ? (
            "Edit my taste"
          ) : (
            <>
              Set my taste<small>1 minute</small>
            </>
          )}
        </em>
      </Link>

      {backend?.on && <ReviewerSection google={backend.google} />}
      {backend?.on && (
        <div id="reviews">
          <MyReviews google={backend.google} />
        </div>
      )}

      <TrustedReviewers />


      {backend?.on && (
        <>
          <h2 className="group-title" id="feedback">
            Feedback
          </h2>
          <p className="note" style={{ padding: "0 var(--pad) 8px" }}>
            Ideas, problems, or just a hello. Every message is read.
          </p>
          <Feedback />
        </>
      )}

      <NoteLink />

      <OfflineSave />

      <h2 className="group-title">Your data</h2>
      <div className="group">
        <button
          className="cell press"
          style={{ width: "100%", textAlign: "left" }}
          onClick={exportList}
        >
          <div className="main">
            <b>Back up list</b>
            <small>
              Save a file with your lists, ratings, notes and taste. Signed in,
              you don’t need this: your lists sync on their own.
            </small>
          </div>
        </button>
        <button
          className="cell press"
          style={{ width: "100%", textAlign: "left" }}
          onClick={() => file.current?.click()}
        >
          <div className="main">
            <b>Import list</b>
            <small>
              Merge a backup file into this device. Nothing already here is
              overwritten.
            </small>
          </div>
        </button>
        {MOVE_FROM && (
          <a className="cell press" href={`https://${MOVE_FROM}/profile/`}>
            <div className="main">
              <b>Bring my list from the old address</b>
              <small>
                Used the app at {MOVE_FROM} before? This picks up anything saved there and merges it here.
              </small>
            </div>
          </a>
        )}
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => e.target.files?.[0] && importList(e.target.files[0])}
        />
        {sharing !== null && (
          <div className="cell">
            <div className="main">
              <b>Share usage data</b>
              <small>
                Helps improve the app and show what festival-goers like: which
                films are opened, shortlisted and planned. This will help us to
                create trending movies and recommend it for you.
              </small>
            </div>
            <button
              className="switch press"
              role="switch"
              aria-checked={sharing}
              aria-label="Share usage data"
              onClick={toggleSharing}
            />
          </div>
        )}
      </div>
      <p className="legal-link">
        <Link href="/privacy/" prefetch={false}>
          Privacy policy
        </Link>
      </p>
    </main>
  );
}
