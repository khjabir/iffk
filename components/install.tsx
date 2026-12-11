"use client";
import { useEffect, useState } from "react";
import { OLD_APP_KEY, openInChromeHref, promptInstall, useInstall, type InstallInfo } from "@/lib/install";
import { track } from "@/lib/track";
import { Sheet, toast } from "./ui";

const LATER_KEY = "iffk26.installLater";
const LATER_DAYS = 7;
export const NEW_NAME = "IFFK Planner"; // short_name in public/manifest.webmanifest
export const OLD_NAME = "IFFK 2026"; // short_name of the app installed from the old address

const ShareIcon = () => (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Share icon" style={{ verticalAlign: "-3px" }}>
    <path d="M12 3v12M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </svg>
);

/** iPhone steps: there is no install prompt in Safari. */
export function IosSteps({ removeOld }: { removeOld?: boolean }) {
  return (
    <ol className="isteps">
      <li>Tap <b>Share</b> <ShareIcon /> at the bottom of Safari (top right on iPad).</li>
      <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>. The <b>{NEW_NAME}</b> icon appears on your home screen.</li>
      {removeOld && <li>Remove the old <b>{OLD_NAME}</b> icon: press and hold it, then tap <b>Remove App</b> (or <b>Delete Bookmark</b>).</li>}
    </ol>
  );
}

/** Android steps when Chrome doesn't offer its install prompt here: the menu always has it. */
export function AndroidSteps({ removeOld }: { removeOld?: boolean }) {
  return (
    <ol className="isteps">
      <li>Tap Chrome’s menu <b>⋮</b> at the top right.</li>
      <li>Tap <b>Install app</b> (on some phones <b>Add to Home screen</b>, then <b>Install</b>). The <b>{NEW_NAME}</b> icon appears on your home screen.</li>
      {removeOld && <li>Remove the old <b>{OLD_NAME}</b> icon: press and hold it, then tap <b>Uninstall</b> (or drag it to Uninstall).</li>}
    </ol>
  );
}

export type Action = "prompt" | "ios" | "chrome" | "menu";

/** What the Install button does on this phone, or null when it shouldn't show. */
export function installAction(i: InstallInfo | null, fromOldApp: boolean): Action | null {
  if (!i || i.standalone || i.installed || i.inApp || !i.mobile) return null;
  if (i.canPrompt) return "prompt";
  if (i.platform === "ios") return "ios";
  if (i.platform !== "android") return null;
  // inside the old icon's small browser window, Chrome can't install: open the page in Chrome itself first
  if (fromOldApp && !i.inChrome) return "chrome";
  // in Chrome without its prompt (it can come a moment late, or Chrome holds it back): the menu always works
  if (fromOldApp || i.inChrome) return "menu";
  return null;
}

export async function runInstall(action: Action, showSteps: () => void) {
  track("install", undefined, action);
  if (action === "prompt") { if (await promptInstall()) toast(`Installed. Open ${NEW_NAME} from your home screen`); }
  else if (action === "chrome") location.href = openInChromeHref("/?install");
  else showSteps();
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
      setFromOld(localStorage.getItem(OLD_APP_KEY) === "1");
      setLater(Date.now() - t < LATER_DAYS * 864e5);
    } catch { setLater(false); }
  }, []);
  // opened in Chrome by "Install in Chrome": go straight to installing
  const switching = !!info?.inChrome && fromOld && !info.installed;
  useEffect(() => { if (switching) setSteps(true); }, [switching]);
  const action = installAction(info, fromOld);
  if (!action || (later && !switching)) return null;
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
      <Sheet open={steps} onClose={() => setSteps(false)} title={fromOld ? `Install ${NEW_NAME}` : "Add to your home screen"}>
        <div className="installsheet">
          {info?.canPrompt && info.platform !== "ios" ? (
            <>
              <p className="note" style={{ marginBottom: 12 }}>Your list is already here.</p>
              <button className="btn primary press" onClick={async () => { track("install", undefined, "prompt"); if (await promptInstall()) { setSteps(false); toast(`Installed. Open ${NEW_NAME} from your home screen`); } }}>Install {NEW_NAME}</button>
              {fromOld && <p className="note" style={{ marginTop: 14 }}>Then remove the old <b>{OLD_NAME}</b> icon: press and hold it, then tap Uninstall.</p>}
            </>
          ) : info?.platform === "ios" ? <IosSteps removeOld={fromOld} /> : <AndroidSteps removeOld={fromOld} />}
        </div>
      </Sheet>
    </div>
  );
}
