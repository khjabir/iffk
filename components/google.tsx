"use client";
import { useEffect, useRef, useState } from "react";
import { actions } from "@/lib/store";
import { deviceId } from "@/lib/track";
import { refreshLikes, resetLikes } from "@/lib/likes";

type GIS = { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } };
let script: Promise<GIS> | null = null;
function loadGis(): Promise<GIS> {
  script ??= new Promise<GIS>((resolve, reject) => {
    const w = window as unknown as { google?: GIS };
    if (w.google?.accounts) return resolve(w.google);
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (w.google ? resolve(w.google) : reject(new Error("no gis")));
    s.onerror = () => { script = null; reject(new Error("offline")); };
    document.head.appendChild(s);
  });
  return script;
}

/** After signing in, load the account's reviewer name and reviews into this device. */
export async function syncReviewer() {
  const d = await (await fetch(`/api/reviewer/?d=${deviceId()}`)).json();
  if (d.signIn) { actions.setAccount(null); return; }
  if ("canRename" in d) actions.setReviewer(d.name, d.canRename, d.renamesLeft);
  if (Array.isArray(d.reviews)) actions.hydrateReviews(d.reviews);
  if ("photo" in d) actions.setPhoto(d.photo);
}

/**
 * The official Sign in with Google button. Google checks the account; the server verifies Google's signed token
 * and keeps the sign-in in a secure cookie. Only the email is stored, and it's never shown publicly.
 */
export function GoogleButton({ clientId, onDone }: { clientId: string; onDone?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    loadGis().then((g) => {
      if (!live || !box.current) return;
      g.accounts.id.initialize({
        client_id: clientId,
        ux_mode: "popup",
        callback: async ({ credential }: { credential: string }) => {
          setBusy(true); setErr(null);
          try {
            const r = await fetch("/api/auth/google/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ credential, d: deviceId() }) });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.ok) throw new Error(d.error || "Couldn’t sign in. Try again.");
            actions.setAccount({ email: d.email, name: d.googleName });
            if (d.reviewer?.name) actions.setReviewer(d.reviewer.name, d.reviewer.canRename, d.reviewer.renamesLeft);
            await syncReviewer().catch(() => {});
            resetLikes(); refreshLikes();
            onDone?.();
          } catch (e) { setErr((e as Error).message); }
          finally { setBusy(false); }
        },
      });
      g.accounts.id.renderButton(box.current, { theme: "filled_black", size: "large", shape: "pill", text: "continue_with", width: Math.min(320, box.current.clientWidth || 320) });
    }).catch(() => setErr("Couldn’t load Google sign-in. Check your connection."));
    return () => { live = false; };
  }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`gsignin${busy ? " busy" : ""}`}>
      {/* Google's button stays in place (it's an iframe we can't disable), hidden under a clear "signing in" state */}
      <div ref={box} aria-hidden={busy || undefined} inert={busy || undefined} />
      {busy && <div className="gbusy" role="status"><span className="gspin" aria-hidden="true" />Signing you in…</div>}
      {err && <p className="formerr" role="alert">{err}</p>}
    </div>
  );
}

export async function signOut() {
  await fetch("/api/auth/google/", { method: "DELETE" }).catch(() => {});
  actions.setAccount(null);
  resetLikes();
}
