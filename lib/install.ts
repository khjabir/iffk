// Installing the app to the home screen.
// Chrome on Android offers an install prompt (the "beforeinstallprompt" event) once, early in the visit, so it is
// caught here as soon as the app starts and kept for the Install buttons. iPhones have no prompt: the steps are shown.
import { useEffect, useState, useSyncExternalStore } from "react";

type Prompt = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: Prompt | null = null;
const subs = new Set<() => void>();
const ping = () => subs.forEach((f) => f());

export const OLD_APP_KEY = "iffk26.fromOldApp"; // opened from the old address's home-screen icon at least once
export const INSTALLED_KEY = "iffk26.installed"; // the new app was installed on this phone
const IN_CHROME = "iffk26.inChrome"; // sessionStorage: this tab was opened in Chrome itself by our "Install in Chrome" link

if (typeof window !== "undefined") {
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as Prompt; ping(); });
  addEventListener("appinstalled", () => { deferred = null; try { localStorage.setItem(INSTALLED_KEY, "1"); } catch {} ping(); });
}

export type Platform = "ios" | "android" | "other";
export type InstallInfo = { platform: Platform; standalone: boolean; inApp: boolean; mobile: boolean; inChrome: boolean; installed: boolean; canPrompt: boolean };

function detect(): Omit<InstallInfo, "canPrompt"> {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  // browsers inside Instagram, Facebook, WhatsApp etc. can't install
  const inApp = /FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|; wv\)/.test(ua) || (ios && !/Safari\//.test(ua));
  // arrived through openInChromeHref (it adds ?install): remember for this tab and tidy the address
  let inChrome = false;
  try {
    const u = new URL(location.href);
    if (u.searchParams.has("install")) { sessionStorage.setItem(IN_CHROME, "1"); u.searchParams.delete("install"); history.replaceState(history.state, "", u.pathname + u.search + u.hash); }
    inChrome = sessionStorage.getItem(IN_CHROME) === "1";
  } catch {}
  let installed = false;
  try { installed = localStorage.getItem(INSTALLED_KEY) === "1"; } catch {}
  return { platform: ios ? "ios" : android ? "android" : "other", standalone, inApp, mobile: ios || android, inChrome, installed };
}

export function useInstall(): InstallInfo | null {
  const canPrompt = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => !!deferred, () => false);
  const [info, setInfo] = useState<Omit<InstallInfo, "canPrompt"> | null>(null);
  useEffect(() => {
    const i = detect();
    setInfo(i);
    // running as the installed app on this address: the old icon is no longer needed
    if (i.standalone) try { localStorage.setItem(INSTALLED_KEY, "1"); } catch {}
  }, []);
  return info ? { ...info, canPrompt } : null;
}

/** Shows Chrome's install prompt. Returns true if the person installed it. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const d = deferred;
  await d.prompt();
  const choice = await d.userChoice?.catch(() => null);
  deferred = null;
  const ok = choice?.outcome === "accepted";
  if (ok) try { localStorage.setItem(INSTALLED_KEY, "1"); } catch {}
  ping();
  return ok;
}

/**
 * On Android, a page opened from another site's home-screen icon shows in a small browser window where Chrome can't
 * install. This link opens the same page in Chrome itself, where the install prompt works.
 */
export function openInChromeHref(path = "/") {
  const { host } = location;
  return `intent://${host}${path}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(`https://${host}${path}`)};end`;
}
