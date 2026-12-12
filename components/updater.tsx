"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "./ui";

const BUILD = process.env.NEXT_PUBLIC_BUILD ?? "dev";
const CHECK_EVERY = 10 * 60e3; // at most one check per 10 minutes (each is one tiny cached request)
const REOPENED = 20 * 60e3; // away this long, coming back feels like opening the app: reload straight away
const DONE_KEY = "iffk26.updated";

/** True while someone's typing or has a sheet open: never reload then, it would lose what they're writing. */
const busy = () => {
  const a = document.activeElement;
  return !!document.querySelector(".sheet") || !!(a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && (a as HTMLInputElement).type !== "checkbox")));
};

/**
 * Keeps an app that's never closed up to date. When it comes back to the foreground (and every 10 minutes while
 * open) it asks which build is live. If there's a newer one, it reloads: at once if the app had been away 20+
 * minutes and nothing is being typed, otherwise on the next page change. Lists are saved on the phone, so a reload
 * loses nothing.
 */
export function Updater() {
  const path = usePathname();
  const pending = useRef(false);
  const lastCheck = useRef(0);
  const hiddenAt = useRef(0);

  useEffect(() => {
    if (BUILD === "dev") return;
    try { if (sessionStorage.getItem(DONE_KEY)) { sessionStorage.removeItem(DONE_KEY); setTimeout(() => toast("Updated to the latest version"), 800); } } catch {}
    const reload = () => { try { sessionStorage.setItem(DONE_KEY, "1"); } catch {} location.reload(); };
    const check = async (awayFor = 0) => {
      if (pending.current || !navigator.onLine || Date.now() - lastCheck.current < CHECK_EVERY) return;
      lastCheck.current = Date.now();
      navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
      try {
        const v = (await (await fetch("/api/version/", { cache: "no-store" })).json()).v;
        if (!v || v === BUILD) return;
        pending.current = true;
        if (awayFor >= REOPENED && !busy()) reload();
      } catch {}
    };
    const vis = () => {
      if (document.hidden) { hiddenAt.current = Date.now(); return; }
      check(hiddenAt.current ? Date.now() - hiddenAt.current : 0);
    };
    lastCheck.current = Date.now(); // just loaded: this is the latest version already
    document.addEventListener("visibilitychange", vis);
    const t = setInterval(() => { if (!document.hidden) check(); }, CHECK_EVERY);
    return () => { document.removeEventListener("visibilitychange", vis); clearInterval(t); };
  }, []);

  // an update is waiting: load the new version as the next page opens (its address is already in the bar)
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (pending.current && !busy()) { try { sessionStorage.setItem(DONE_KEY, "1"); } catch {} location.reload(); }
  }, [path]);
  return null;
}
