"use client";
import { useEffect } from "react";
import { actions, getState, onStoreChange } from "@/lib/store";

/**
 * Keeps lists in sync with the Google account while someone is signed in.
 * - On opening the app, on coming back to it, and right after signing in: send this device's copy and take
 *   back the merged copy (so changes made on another device show up).
 * - After any change here: send it a moment later, grouped with other quick changes.
 * Signed out, it does nothing and the lists stay on this device only.
 */
let running = false;
let again = false;
let lastSent = "";

export async function syncNow() {
  if (running) { again = true; return; }
  const s = getState();
  if (!s.me?.account || typeof navigator === "undefined" || !navigator.onLine) return;
  running = true;
  try {
    const doc = actions.cloudDoc();
    const body = JSON.stringify({ doc });
    const r = await fetch("/api/lists/", { method: "POST", headers: { "content-type": "application/json" }, body });
    if (r.status === 401) { actions.setAccount(null); return; }
    if (!r.ok) return;
    const d = await r.json().catch(() => null);
    if (d?.doc) actions.applyCloud(d.doc);
    lastSent = JSON.stringify(actions.cloudDoc());
  } catch {
    // offline or the server is busy: try again on the next change or when the app is opened again
  } finally {
    running = false;
    if (again) { again = false; void syncNow(); }
  }
}

export function CloudSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let account = getState().me?.account?.email ?? getState().me?.account?.name ?? null;
    const later = () => { clearTimeout(timer); timer = setTimeout(() => void syncNow(), 1500); };
    void syncNow();
    const off = onStoreChange(() => {
      const s = getState();
      const now = s.me?.account ? (s.me.account.email ?? s.me.account.name ?? "signed-in") : null;
      if (now && now !== account) { account = now; void syncNow(); return; } // just signed in
      account = now;
      if (!now) return;
      if (JSON.stringify(actions.cloudDoc()) !== lastSent) later();
    });
    const back = () => { if (document.visibilityState === "visible") void syncNow(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => { off(); clearTimeout(timer); document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back); };
  }, []);
  return null;
}
