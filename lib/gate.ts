"use client";
/**
 * Checks before posting a public review: it must come from a real phone, not a desktop browser,
 * not a desktop pretending to be a phone (Chrome DevTools device mode), and not a private/incognito window.
 *
 * These are speed bumps for casual abuse, not proof: anyone determined can fake a browser.
 * Real verification is Google sign-in (see lib/server/auth.ts). The server repeats the phone check
 * on the request's user agent.
 */
export type GateResult = { ok: true } | { ok: false; reason: "desktop" | "emulated" | "private" | "closed"; message: string };

const MOBILE_UA = /Android|iPhone|iPod|iPad|Mobile|Windows Phone|Opera Mini|IEMobile/i;
const DESKTOP_GPU = /NVIDIA|GeForce|Quadro|Radeon|AMD|Intel|Iris|Metal Renderer: Apple M|Apple M\d|SwiftShader|llvmpipe|Direct3D|D3D11/i;

function isMobileDevice() {
  const ua = navigator.userAgent;
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  // iPadOS Safari reports itself as a Mac, but has a touch screen
  const iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const says = uaData?.mobile === true || MOBILE_UA.test(ua) || iPadOS;
  const touch = navigator.maxTouchPoints > 0 && matchMedia("(pointer: coarse)").matches;
  return says && touch;
}

/** DevTools device mode shrinks the page but not the browser window, and keeps the computer's graphics card. */
function looksEmulated() {
  const { outerWidth, innerWidth, screen } = window;
  // on phones the window is the screen; in device mode the real window is much wider than the emulated screen
  if (outerWidth > 0 && outerWidth - innerWidth > 120 && outerWidth > screen.width + 120) return true;
  try {
    const gl = document.createElement("canvas").getContext("webgl") as WebGLRenderingContext | null;
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    const renderer = ext ? String(gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    if (renderer && DESKTOP_GPU.test(renderer)) return true;
  } catch {}
  return false;
}

/** Best-effort private-window detection. Only answers true when the browser clearly behaves like a private window. */
async function looksPrivate(): Promise<boolean> {
  if (matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone) return false; // an installed app is never private
  const ua = navigator.userAgent;
  try {
    // Safari (iPhone, iPad): private windows refuse the origin-private file system
    if (/Safari/.test(ua) && !/Chrome|CriOS|Android|FxiOS|EdgiOS/.test(ua) && navigator.storage?.getDirectory) {
      try { await navigator.storage.getDirectory(); } catch (e) { if (String((e as Error)?.message).includes("unknown transient reason")) return true; }
      return false;
    }
    // Firefox: no service workers in private windows
    if (/Firefox|FxiOS/.test(ua)) return !("serviceWorker" in navigator);
    // Chromium (Chrome, Samsung Internet, Edge): incognito storage is held in memory, so its quota is tiny compared with a normal profile
    if (navigator.storage?.estimate) {
      const { quota = 0 } = await navigator.storage.estimate();
      const heap = (performance as Performance & { memory?: { jsHeapSizeLimit?: number } }).memory?.jsHeapSizeLimit ?? 1073741824;
      return quota > 0 && quota < 2 * heap && quota < 1.5 * 1024 ** 3;
    }
  } catch {}
  return false;
}

let cached: Promise<GateResult> | null = null;

export function canPostReview(): Promise<GateResult> {
  cached ??= (async (): Promise<GateResult> => {
    if (!isMobileDevice()) return { ok: false, reason: "desktop", message: "Public reviews can only be posted from a phone, so every review comes from someone at the festival. You can still rate and keep private notes here." };
    if (looksEmulated()) return { ok: false, reason: "emulated", message: "This looks like a computer pretending to be a phone. Public reviews can only be posted from a real phone." };
    if (await looksPrivate()) return { ok: false, reason: "private", message: "Public reviews can’t be posted from a private or incognito window. Open the app in a normal window, or install it, to share a review." };
    return { ok: true };
  })();
  return cached;
}
