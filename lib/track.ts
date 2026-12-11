"use client";
/**
 * Usage tracking, as described in the privacy policy (/privacy/): a random id per device (linked to the Google account
 * for signed-in people; no raw IPs), and which screens and films are opened, shortlisted, rated, planned and searched for. Events are queued and sent in small batches (every ~15s
 * and when the app goes to the background), so they cost very few requests and work on patchy networks.
 * People can switch it off in their Profile.
 */
type Ev = [string, string | null, string | null, number | null];

const QKEY = "iffk26.queue";
const DKEY = "iffk26.device";
const OFF = "iffk26.noanalytics";
const OFF_SENT = "iffk26.noanalytics.sent"; // the server has been told sharing is off
let timer: ReturnType<typeof setTimeout> | null = null;
const recentViews = new Map<string, number>();

export function deviceId() {
  if (typeof window === "undefined") return "";
  let id = localStorage.getItem(DKEY);
  if (!id) {
    id = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^\w-]/g, "");
    try { localStorage.setItem(DKEY, id); } catch {}
  }
  return id;
}

export const analyticsOff = () => typeof window !== "undefined" && localStorage.getItem(OFF) === "1";
export function setAnalyticsOff(off: boolean) {
  const was = analyticsOff();
  try { off ? localStorage.setItem(OFF, "1") : localStorage.removeItem(OFF); if (off) localStorage.removeItem(QKEY); localStorage.removeItem(OFF_SENT); } catch {}
  if (was !== off) sendChoice(off);
}

/**
 * Tell the server once that this device turned usage sharing off (or back on). It's the only thing sent while
 * sharing is off: no screens or films, just the choice, so the organisers know to leave this device out.
 */
async function sendChoice(off: boolean) {
  try {
    if (!navigator.onLine || !(await backendEnabled())) return;
    const r = await fetch("/api/track/", { method: "POST", keepalive: true, headers: { "content-type": "text/plain" },
      body: JSON.stringify({ d: deviceId(), s: false, e: [[off ? "optout" : "optin", null, null, null]] }) });
    if (r.ok && off) localStorage.setItem(OFF_SENT, "1");
  } catch {}
}

export type BackendStatus = { enabled: boolean; google: string | null; gate: boolean };
let status: BackendStatus | null = null;
let checking: Promise<BackendStatus> | null = null;

const STATUS_TTL = 10 * 60 * 1000;
let statusAt = 0;
/**
 * Whether the backend is connected, the Google client ID if reviewers sign in with Google, and whether
 * reviews only open after screenings. Re-checked every 10 minutes, so turning a setting on in Vercel reaches open apps.
 */
export function backendStatus(): Promise<BackendStatus> {
  if (status && Date.now() - statusAt < STATUS_TTL) return Promise.resolve(status);
  try {
    const s = JSON.parse(sessionStorage.getItem("iffk26.status2") || "null") as { at: number; v: BackendStatus } | null;
    if (s && Date.now() - s.at < STATUS_TTL) { status = s.v; statusAt = s.at; return Promise.resolve(status); }
  } catch {}
  checking ??= fetch("/api/status/").then((r) => r.json()).then((d) => ({ enabled: !!d.enabled, google: d.google || null, gate: !!d.gate }))
    .catch(() => status ?? { enabled: false, google: null, gate: false }).then((v) => {
      status = v; statusAt = Date.now(); checking = null;
      try { sessionStorage.setItem("iffk26.status2", JSON.stringify({ at: statusAt, v })); } catch {}
      return v;
    });
  return checking;
}

/** Whether the backend is connected. */
export const backendEnabled = () => backendStatus().then((s) => s.enabled);

function readQ(): Ev[] { try { return JSON.parse(localStorage.getItem(QKEY) || "[]"); } catch { return []; } }
function writeQ(q: Ev[]) { try { localStorage.setItem(QKEY, JSON.stringify(q.slice(-300))); } catch {} }

export function track(type: string, slug?: string | null, val?: string | null, num?: number | null) {
  if (typeof window === "undefined" || analyticsOff()) return;
  if (type === "view" && slug) {
    const last = recentViews.get(slug) ?? 0;
    if (Date.now() - last < 30 * 60 * 1000) return; // coming back to a film within 30 min isn't a new view
    recentViews.set(slug, Date.now());
  }
  const q = readQ();
  if (type === "taste") for (let i = q.length - 1; i >= 0; i--) if (q[i][0] === "taste") q.splice(i, 1); // only latest taste matters
  q.push([type, slug ?? null, val ?? null, num ?? null]);
  writeQ(q);
  timer ??= setTimeout(() => { timer = null; flush(); }, 15000);
}

export async function flush(beacon = false) {
  if (typeof window === "undefined" || !navigator.onLine) return;
  if (analyticsOff()) { // turned off before the server was told (offline then, or an older version of the app)
    try { if (!beacon && localStorage.getItem(OFF_SENT) !== "1") await sendChoice(true); } catch {}
    return;
  }
  const q = readQ();
  if (!q.length || !(await backendEnabled())) return;
  const body = JSON.stringify({ d: deviceId(), s: matchMedia("(display-mode: standalone)").matches, e: q.slice(0, 80) });
  writeQ(q.slice(80));
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon("/api/track/", new Blob([body], { type: "text/plain" }));
    return;
  }
  try {
    const r = await fetch("/api/track/", { method: "POST", body, keepalive: true, headers: { "content-type": "text/plain" } });
    if (!r.ok && r.status >= 500) writeQ([...q.slice(0, 80), ...readQ()]); // keep for a later try
  } catch {
    writeQ([...q.slice(0, 80), ...readQ()]);
  }
}

if (typeof window !== "undefined") {
  addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(true); });
  addEventListener("online", () => flush());
  setTimeout(() => flush(), 4000); // send anything left from a previous offline session
}
