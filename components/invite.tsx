"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SCHEDULED_SLUGS } from "@/lib/data";
import { track } from "@/lib/track";

/**
 * A slim "Plan your IFFK with this app" bar for someone who arrives on a film page (usually a shared review link)
 * on their very first visit. Shown once, on that page only, and never in the installed app.
 *
 * "First visit" is read when the app's code loads, before anything on the page writes to the phone's storage. Anyone
 * who has used the app in this browser before is left alone: a saved list or plan, a device ID, any other setting the
 * app keeps, or the app's offline helper already running here. People who had a list at the old address get it
 * carried over before this runs (lib/move), so they count as returning too.
 */
const SEEN_KEY = "iffk26.invited";
const FIRST = (() => {
  if (typeof window === "undefined") return false;
  try {
    if (navigator.serviceWorker?.controller) return false;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      // "oldChecked" is written on a first visit by the address-move check itself, so it says nothing about the person
      if (k.startsWith("iffk26.") && k !== "iffk26.oldChecked") return false;
    }
    return true;
  } catch { return false; }
})();

export function Invite() {
  const path = usePathname() || "/";
  const landing = useRef<string | null>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (landing.current === null) landing.current = path;
    if (path !== landing.current) { setShow(false); return; } // only on the page they landed on
    if (!FIRST || !path.startsWith("/film/")) return;
    if (matchMedia("(display-mode: standalone)").matches) return;
    const slug = path.split("/")[2] ?? null;
    const viaReview = location.hash.startsWith("#review-");
    const t = setTimeout(() => {
      setShow(true);
      try { localStorage.setItem(SEEN_KEY, "1"); } catch {}
      track("invite", slug, viaReview ? "shown:review" : "shown:film");
    }, viaReview ? 2600 : 1800); // after the shared review has scrolled into view
    return () => clearTimeout(t);
  }, [path]);
  if (!show) return null;
  const slug = path.split("/")[2] ?? null;
  const close = () => { setShow(false); track("invite", slug, "close"); };
  return (
    <div className="invite" role="region" aria-label="About this app">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="" width={36} height={36} />
      <div className="invite-text">
        <b>Plan your IFFK with this app</b>
        <span>{SCHEDULED_SLUGS.size ? `${SCHEDULED_SLUGS.size} films, ` : ""}schedule, reviews. Free.</span>
      </div>
      <Link href="/" className="btn primary press" prefetch={false} onClick={() => { setShow(false); track("invite", slug, "start"); }}>Start</Link>
      <button className="invite-x press" aria-label="Close" onClick={close}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
  );
}
