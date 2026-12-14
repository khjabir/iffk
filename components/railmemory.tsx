"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Remembers how far each sideways-scrolling row (film shelves, stills) was scrolled on a page, so going into a film
 * and pressing Back returns to the same spot instead of the start of the row. One listener for the whole app.
 * Rows are told apart by their shelf title (rows that appear later, like Trending, still find their place).
 * Kept for this browser tab only (sessionStorage), a few bytes per row.
 */
const KEY = "iffk26.railx";
const SEL = ".rail, .stills";

const read = (): Record<string, number> => { try { return JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch { return {}; } };
function nameOf(el: Element) {
  const box = el.closest("section, .shelf") ?? el.parentElement;
  const h = box?.querySelector("h2, h3")?.textContent?.trim();
  if (h) return h;
  return String([...document.querySelectorAll(SEL)].indexOf(el));
}
const keyOf = (el: Element) => `${location.pathname}${location.search}|${nameOf(el)}`;

export function RailMemory() {
  const path = usePathname();

  // save while scrolling (once per frame at most)
  useEffect(() => {
    let raf = 0;
    const pending = new Set<Element>();
    const onScroll = (e: Event) => {
      const el = e.target as Element;
      if (!(el instanceof HTMLElement) || !el.matches(SEL)) return;
      pending.add(el);
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const all = read();
        for (const r of pending) { const left = Math.round((r as HTMLElement).scrollLeft); if (left > 0) all[keyOf(r)] = left; else delete all[keyOf(r)]; }
        pending.clear();
        const keys = Object.keys(all);
        if (keys.length > 200) for (const k of keys.slice(0, keys.length - 200)) delete all[k];
        try { sessionStorage.setItem(KEY, JSON.stringify(all)); } catch {}
      });
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, []);

  // restore on arriving at a page, including rows that render a moment later
  useEffect(() => {
    const saved = read();
    const done = new WeakSet<Element>();
    const restore = () => {
      for (const el of document.querySelectorAll<HTMLElement>(SEL)) {
        if (done.has(el)) continue;
        const left = saved[keyOf(el)];
        if (!left) continue;
        if (el.scrollWidth - el.clientWidth < left - 4) continue; // not filled in yet: try again when it is
        done.add(el);
        el.style.scrollSnapType = "none"; // so the snap doesn't pull it back while jumping there
        el.scrollLeft = left;
        requestAnimationFrame(() => { el.style.scrollSnapType = ""; });
      }
    };
    restore();
    const mo = new MutationObserver(restore);
    mo.observe(document.body, { childList: true, subtree: true });
    const stop = setTimeout(() => mo.disconnect(), 4000);
    return () => { mo.disconnect(); clearTimeout(stop); };
  }, [path]);

  return null;
}
