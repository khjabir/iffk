"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { actions, useStore } from "@/lib/store";
import { carryHref, MERGE_KEY, MOVED_KEY } from "@/lib/move";
import { OLD_APP_KEY, useInstall } from "@/lib/install";
import { AndroidSteps, installAction, IosSteps, NEW_NAME, OLD_NAME, runInstall } from "./install";
import { Sheet } from "./ui";

type Note = { account?: boolean; installed?: boolean; quiet?: boolean; ios?: boolean };
const IOS_HINT_KEY = "iffk26.iosEmptyHint";
const SEEN_KEY = "iffk26.moveSeen"; // the "we've moved" note was shown on this device
const OLD_LATER_KEY = "iffk26.oldIconLater"; // "Later" on the switch-icon card
const later = (k: string, h: number) => { try { return Date.now() - Number(localStorage.getItem(k) || 0) < h * 3600e3; } catch { return false; } };

/**
 * After arriving from the old web address: finish merging the lists, then
 * - from a browser: say once that the app moved (every later visit just merges quietly);
 * - from the old home-screen icon (it opens this address in a small browser window): offer to install the new icon,
 *   every time until they do or tap Later.
 */
export function MoveNotice() {
  const [note, setNote] = useState<Note | null>(null);
  const [steps, setSteps] = useState(false);
  const [iosHidden, setIosHidden] = useState(false);
  const hideIos = () => { try { localStorage.setItem(IOS_HINT_KEY, String(Date.now())); } catch {} setIosHidden(true); };
  const info = useInstall();
  const signedIn = useStore((s) => !!s.me?.account);
  const hasList = useStore((s) => Object.keys(s.list).length > 0);
  useEffect(() => {
    // lists brought over from the old address: merged here, and only then removed (so a closed tab can't lose them)
    try {
      const pending = localStorage.getItem(MERGE_KEY);
      if (pending) { actions.importMoved(JSON.parse(pending)); localStorage.removeItem(MERGE_KEY); }
    } catch {}
    try {
      const raw = sessionStorage.getItem(MOVED_KEY);
      if (!raw) return;
      const n = JSON.parse(raw) as Note;
      if (n.installed) localStorage.setItem(OLD_APP_KEY, "1");
      const show = n.quiet ? false : n.installed ? !later(OLD_LATER_KEY, 20) : localStorage.getItem(SEEN_KEY) !== "1";
      if (!show) { sessionStorage.removeItem(MOVED_KEY); return; }
      setNote(n);
    } catch {}
  }, []);
  // a newly added iPhone icon starts with empty storage: say how to bring the list in
  const iosEmpty = !iosHidden && info?.platform === "ios" && info.standalone && !hasList && !signedIn && !later(IOS_HINT_KEY, 24 * 365);
  if (!note && iosEmpty) return (
    <div className="movenote big" role="status">
      <b>Bring your list into this icon</b>
      <p>On iPhone, a home-screen icon keeps its own storage, so your list from Safari isn’t here yet. Sign in with Google in Safari, then here, and it syncs. Or in Safari use Profile, Back up list, then Import list here.</p>
      <div className="moveacts">
        <Link prefetch={false} className="btn primary press" href="/profile/" onClick={hideIos}>Open Profile</Link>
        <button className="btn quiet press" onClick={hideIos}>I’m new here</button>
      </div>
    </div>
  );
  if (!note) return null;
  const close = (k?: string) => {
    try { sessionStorage.removeItem(MOVED_KEY); localStorage.setItem(SEEN_KEY, "1"); if (k) localStorage.setItem(k, String(Date.now())); } catch {}
    setNote(null);
  };

  if (note.installed) {
    // the new app is already on this phone: only the old icon is left to remove
    if (info?.installed) return (
      <div className="movenote big" role="status">
        <b>You can remove this old icon</b>
        <p>{NEW_NAME} is installed on this phone. The <b>{OLD_NAME}</b> icon you just opened is the old one: press and hold it, then tap {info.platform === "ios" ? "Remove App" : "Uninstall"}. Your list is in {NEW_NAME}.</p>
        <div className="moveacts"><button className="btn primary press" onClick={() => close(OLD_LATER_KEY)}>OK</button></div>
      </div>
    );
    const action = installAction(info, true) ?? (info?.platform === "ios" ? "ios" : null);
    return (
      <>
      {!steps && <div className="movenote big" role="dialog" aria-label={`Install ${NEW_NAME}`}>
        <b>Get the new app: {NEW_NAME}</b>
        <p>This <b>{OLD_NAME}</b> icon points to our old address, so the app now opens in a browser window. Install <b>{NEW_NAME}</b> once for the full-screen app, then remove this old icon. Your list is already here.</p>
        <div className="moveacts">
          {action && <button className="btn primary press" onClick={() => runInstall(action, () => setSteps(true))}>{action === "chrome" ? "Install in Chrome" : `Install ${NEW_NAME}`}</button>}
          <button className="btn quiet press" onClick={() => close(OLD_LATER_KEY)}>Later</button>
        </div>
      </div>}
        <Sheet open={steps} onClose={() => setSteps(false)} title={`Install ${NEW_NAME}`}>
          <div className="installsheet">
          {info?.platform !== "ios" ? <AndroidSteps removeOld /> : <>
          {/* the old icon's window can't add to the home screen; Safari can, so open this page there with the list */}
          <p className="note" style={{ marginBottom: 12 }}>First open this page in Safari. Your list comes along.</p>
          <a className="btn primary press" href={carryHref(`x-safari-https://${location.host}/`)}>Open in Safari</a>
          <p className="note" style={{ margin: "16px 0 8px" }}>Then, in Safari:</p>
          <IosSteps removeOld />
          {hasList && !signedIn && <p className="note" style={{ marginTop: 12 }}>Tip: on iPhone a new icon starts with its own storage. Sign in with Google in Profile first and your list appears in {NEW_NAME} too.</p>}
          </>}
          </div>
        </Sheet>
      </>
    );
  }

  return (
    <div className="movenote" role="status">
      <b>We’ve moved to {location.host}</b>
      <p>Your lists, screenings and ratings came with you.
        {note.account && <> Sign in again in <Link prefetch={false} href="/profile/" onClick={() => close()}>Profile</Link> to keep them syncing.</>}
      </p>
      <button className="linkbtn press" onClick={() => close()}>OK</button>
    </div>
  );
}
