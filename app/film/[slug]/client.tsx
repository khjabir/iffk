"use client";
import { useState } from "react";
import { actions, useStore, type Pick } from "@/lib/store";
import { Sheet, toast, TopBar } from "@/components/ui";
import { I, PickIcon } from "@/components/icons";
import type { Film } from "@/lib/types";
import { SiteLogo, LINK_DOMAIN } from "@/components/logos";
import { TakeSheet } from "@/components/take";
import { WatchedPicker } from "@/components/watched";
import { track } from "@/lib/track";
import { useEffect } from "react";

export function FilmTopBar({ title, slug }: { title: string; slug: string }) {
  useEffect(() => { track("view", slug); }, [slug]);
  const share = async () => {
    track("share", slug, "film");
    const url = location.href;
    if (navigator.share) { try { await navigator.share({ title, text: `${title} at IFFK 2026`, url }); return; } catch { return; } }
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  };
  return <TopBar title={title} right={<button className="iconbtn press" aria-label="Share" onClick={share}><I.share /></button>} />;
}

const PICKS: { key: Pick; label: string; sub: string; done: string }[] = [
  { key: "must", label: "Must see", sub: "top priority", done: "Added to Must see" },
  { key: "maybe", label: "Maybe", sub: "if time allows", done: "Added to Maybe" },
  { key: "seen", label: "Seen", sub: "rate & review", done: "Marked as seen" },
];

export function Ticket({ slug, trailer, title }: { slug: string; title: string; trailer: Film["trailer"] }) {
  const pick = useStore((s) => s.list[slug]?.pick);
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(false);
  return (
    <>
      <TakeSheet slug={slug} title={title} open={rating} onClose={() => setRating(false)} />
      <div className="ticket ui">
        <div className="picks" role="group" aria-label="Add to my festival">
          {PICKS.map((p) => (
            <button key={p.key} className="press" aria-pressed={pick === p.key}
              onClick={() => {
                const off = pick === p.key;
                actions.setPick(slug, off ? null : p.key);
                if (!off && p.key === "seen") setRating(true); // ask for a rating straight away
                else toast(off ? "Removed from your list" : p.done);
              }}>
              <span className="pk"><PickIcon pick={p.key} size={13} />{p.label}</span><small>{p.sub}</small>
            </button>
          ))}
        </div>
        <div className="stub">
          <button className="press" disabled={!trailer} onClick={() => { setOpen(true); track("trailer", slug); }} aria-label={trailer ? "Play trailer" : "No trailer found"}>
            <I.play />{trailer ? "Trailer" : "No trailer"}
          </button>
        </div>
      </div>
      <WatchedPicker slug={slug} title={title} />
      {trailer && (
        <Sheet open={open} onClose={() => setOpen(false)} title={`${title} trailer`}>
          <div className="video">
            {trailer.kind === "youtube" ? (
              <iframe src={`https://www.youtube-nocookie.com/embed/${trailer.id}?autoplay=1&playsinline=1&rel=0`} title={`${title} trailer`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
            ) : (
              <video src={trailer.url} controls autoPlay playsInline />
            )}
          </div>
          <p className="note withlogo" style={{ padding: "10px var(--pad) 0" }}>
            <SiteLogo domain={LINK_DOMAIN[trailer.source]} size={16} />
            {trailer.source === "YouTube search"
              ? `From YouTube${trailer.channel ? ` (${trailer.channel})` : ""}. Checked against this film’s ${(trailer.evidence?.length ? trailer.evidence : ["details"]).map((x) => x.replace("festival channel", "festival history")).join(", ")}.`
              : trailer.source === "MUBI" ? "Trailer from MUBI, matched to this exact film." : `Trailer via ${trailer.source}.`}
          </p>
        </Sheet>
      )}
    </>
  );
}

export function NotInterested({ slug }: { slug: string }) {
  const pick = useStore((s) => s.list[slug]?.pick);
  if (pick === "skip") {
    return (
      <div className="skipbar ui" role="status">
        <PickIcon pick="skip" size={18} />
        <span>Not interested. It’s greyed out in every list.</span>
        <button className="linkbtn press" onClick={() => { actions.setPick(slug, null); toast("Back in your lists"); }}>Undo</button>
      </div>
    );
  }
  return (
    <div style={{ padding: "10px var(--pad) 0" }}>
      <button className="skipbtn press" onClick={() => { actions.setPick(slug, "skip"); toast("Marked not interested"); }}>
        <PickIcon pick="skip" size={16} />Not interested
      </button>
    </div>
  );
}

/* ---------- synopsis: IFFK handbook text in English and Malayalam ---------- */
const LANG_KEY = "iffk26.synlang";

export function Synopsis({ en, ml, page, other, otherSource }: { en: string | null; ml: string | null; page?: number; other: string | null; otherSource: string | null }) {
  const [lang, setLang] = useState<"en" | "ml">("en");
  useEffect(() => {
    try { if (localStorage.getItem(LANG_KEY) === "ml" && ml) setLang("ml"); } catch { /* storage unavailable */ }
  }, [ml]);
  const pick = (l: "en" | "ml") => {
    setLang(l);
    try { localStorage.setItem(LANG_KEY, l); } catch { /* storage unavailable */ }
  };
  const fromHandbook = !!(en || ml);
  const text = lang === "ml" && ml ? ml : en ?? other;
  const showOther = fromHandbook && other && other !== en;
  return (
    <section className="block synblock">
      {en && ml && (
        <div className="seg synseg" role="group" aria-label="Synopsis language">
          <button aria-pressed={lang === "en"} onClick={() => pick("en")}>English</button>
          <button aria-pressed={lang === "ml"} onClick={() => pick("ml")} lang="ml">മലയാളം</button>
        </div>
      )}
      {text && <p className={`synopsis${lang === "ml" && ml ? " ml" : ""}`} lang={lang === "ml" && ml ? "ml" : "en"}>{text}</p>}
      {fromHandbook && (showOther || ml) && <p className="src">From the IFFK 2026 festival handbook{page ? `, page ${page}` : ""}</p>}
      {showOther && (
        <details className="othersyn">
          <summary className="linkbtn">Synopsis from {otherSource ?? "another source"}</summary>
          <p className="synopsis">{other}</p>
        </details>
      )}
      {!fromHandbook && otherSource && otherSource !== "IFFK" && <p className="src">Synopsis from {otherSource}</p>}
    </section>
  );
}
