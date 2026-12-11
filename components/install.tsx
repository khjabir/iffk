"use client";
import { useEffect, useState } from "react";
import { OLD_APP_KEY, openInChromeHref, promptInstall, useInstall, type InstallInfo } from "@/lib/install";
import { track } from "@/lib/track";
import { Sheet, toast } from "./ui";

const LATER_KEY = "iffk26.installLater";
const LATER_DAYS = 7;

/** iPhone steps: there is no install prompt in Safari. */
export function IosSteps() {
  return (
    <ol className="isteps">
      <li>Tap <b>Share</b> <ShareIcon /> at the bottom of Safari (top right on iPad).</li>
      <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
      <li>Tap <b>Add</b>. The IFFK icon appears on your home screen.</li>
    </ol>
  );
}
const ShareIcon = () => (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Share icon" style={{ verticalAlign: "-3px" }}>
    <path d="M12 3v12M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </svg>
);

/** What the Install button does on this phone, or null when it shouldn't show. */
export function installAction(i: InstallInfo | null, fromOldApp: boolean): "prompt" | "ios" | "chrome" | null {
  if (!i || i.standalone || i.inApp || !i.mobile) return null;
  if (i.canPrompt) return "prompt";
  if (i.platform === "ios") return "ios";
  // Android without a prompt: already installed, or inside the old icon's small browser window
  if (i.platform === "android" && fromOldApp) return "chrome";
  return null;
}

export async function runInstall(action: "prompt" | "ios" | "chrome", showSteps: () => void) {
  track("install", undefined, action);
  if (action === "prompt") { if (await promptInstall()) toast("Installed. Open IFFK 2026 from your home screen"); }
  else if (action === "ios") showSteps();
  else location.href = openInChromeHref("/?install");
}

/** A small Install app button on the home page, for people using the app in a phone browser. */
export function InstallButton() {
  const info = useInstall();
  const [later, setLater] = useState(true);
  const [fromOld, setFromOld] = useState(false);
  const [steps, setSteps] = useState(false);
  useEffect(() => {
    try {
      const t = Number(localStorage.getItem(LATER_KEY) || 0);
      setLater(Date.now() - t < LATER_DAYS * 864e5);
      setFromOld(localStorage.getItem(OLD_APP_KEY) === "1");
    } catch { setLater(false); }
  }, []);
  const action = installAction(info, fromOld);
  if (!action || later) return null;
  return (
    <div className="installbar">
      <button className="btn primary press installbtn" onClick={() => runInstall(action, () => setSteps(true))}>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>
        {action === "chrome" ? "Install in Chrome" : "Install app"}
      </button>
      <span>Full screen, its own icon, works offline.</span>
      <button className="installx press" aria-label="Hide for now" onClick={() => { try { localStorage.setItem(LATER_KEY, String(Date.now())); } catch {} setLater(true); }}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
      <Sheet open={steps} onClose={() => setSteps(false)} title="Add to your home screen">
        <div className="installsheet"><IosSteps /></div>
      </Sheet>
    </div>
  );
}
