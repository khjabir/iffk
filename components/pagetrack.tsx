"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/track";

/** "/browse/country/" → "/browse/". Film pages are already counted as film views, and the admin page is never counted. */
const SECTIONS = new Set(["films", "browse", "search", "list", "schedule", "taste", "profile", "audience", "privacy"]);
const section = (path: string) => {
  const first = path.split("/").filter(Boolean)[0];
  return !first ? "/" : SECTIONS.has(first) ? `/${first}/` : null;
};

/**
 * Which parts of the app people use (one "page" event per screen they open), and, once per visit, where they
 * came from: a link's utm_source (e.g. ?utm_source=onmanorama), the site that linked here, the home-screen icon, or direct.
 * Described in the privacy policy.
 */
export function PageTrack() {
  const path = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!section(location.pathname) && !location.pathname.startsWith("/film/")) return; // e.g. the admin page
    try {
      if (sessionStorage.getItem("iffk26.arrived")) return;
      sessionStorage.setItem("iffk26.arrived", "1");
    } catch { return; }
    const url = new URL(location.href);
    const p = url.searchParams;
    let ref = "";
    try { ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : ""; } catch {}
    if (ref === location.hostname.replace(/^www\./, "")) ref = "";
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    const clean = (v: string | null) => (v ?? "").toLowerCase().replace(/[^\w.-]/g, "").slice(0, 40);
    const source = clean(p.get("utm_source") || p.get("ref")) || ref || (standalone ? "home-screen" : "direct");
    track("arrive", null, [source, clean(p.get("utm_medium")), clean(p.get("utm_campaign")), ref].join("|"));
    // tidy the address bar so a shared link doesn't carry the tag along
    if ([...p.keys()].some((k) => k.startsWith("utm_") || k === "ref")) {
      for (const k of [...p.keys()]) if (k.startsWith("utm_") || k === "ref") p.delete(k);
      history.replaceState(history.state, "", url.pathname + (p.toString() ? `?${p}` : "") + url.hash);
    }
  }, []);

  useEffect(() => {
    const s = path ? section(path) : null;
    if (!s || s === last.current) return;
    last.current = s;
    track("page", null, s);
  }, [path]);

  return null;
}
