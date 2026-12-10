"""Find a YouTube trailer and only accept it with evidence that it is this exact film.

A title match alone is never enough: many festival films share titles with other films.
Each candidate needs at least one strong signal in its title, description or channel:
  - a director's name
  - a lead actor's name
  - the original-language title (when it differs from the English title)
  - a production company
  - a festival channel from this film's own festival history (e.g. the IFFR channel for an IFFR film)
and must not be older than the film itself.
"""
import re
from unidecode import unidecode
from rapidfuzz import fuzz
from yt import search

TRAILERISH = ("trailer", "teaser", "clip", "promo", "first look", "tráiler", "bande annonce", "bande-annonce", "fragman", "трейлер", "預告", "预告", "予告")
FEST_CHANNEL_WORDS = ("festival", "iffr", "tiff", "berlinale", "biff", "sgiff", "iffk", "locarno", "cannes", "venice", "biennale", "sundance",
                      "karlovy", "busan", "rotterdam", "film fest", "viff", "miff", "siff", "bfi", "nyff", "filmfest")


def low(s):
    return unidecode(s or "").lower()


def norm(s):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]+", " ", low(s))).strip()


def has_name(name, text):
    """Full name match, or a distinctive surname plus first initial."""
    n, t = norm(name), norm(text)
    if len(n) < 4:
        return False
    if re.search(r"(?:^| )" + re.escape(n) + r"(?: |$)", t):
        return True
    parts = n.split()
    if len(parts) >= 2 and len(parts[-1]) >= 5:
        # "A. Vincent" / "Vincent, A." style: surname plus the first name's initial as its own word
        initial = parts[0][0]
        if re.search(r"(?:^| )" + re.escape(initial) + r"(?: \S+)? " + re.escape(parts[-1]) + r"(?: |$)", t):
            return True
    return False


def title_in(title, text):
    tn, xn = norm(title), norm(text)
    if len(tn) < 3:
        return False
    return bool(re.search(r"(?:^| )" + re.escape(tn) + r"(?: |$)", xn)) or (len(tn) > 8 and fuzz.partial_ratio(tn, xn) >= 92)


NEAR = {"official", "trailer", "teaser", "clip", "first", "look", "movie", "film", "new", "international", "hd", "4k", "exclusive",
        "promo", "tiff", "biff", "sgiff", "iffr", "iffk", "bfi", "the", "a", "festival", "1", "2", "3"}


def standalone(title, video_title):
    """The title appears with only trailer/festival words (or separators) around it, not inside a longer phrase."""
    t, v = norm(title), norm(video_title)
    m = re.search(r"(?:^| )" + re.escape(t) + r"(?: |$)", v)
    if not m:
        return False
    ok = lambda w: w in NEAR or re.fullmatch(r"[a-z]*\d{4}", w) or re.fullmatch(r"\d+", w)
    before, after = v[:m.start()].split(), v[m.end():].split()
    return (not before or ok(before[-1])) and (not after or ok(after[0]))


def age_years(age):
    m = re.match(r"(?:streamed )?(\d+)\s*(second|minute|hour|day|week|month|mo|year|y)\w*", (age or "").lower())
    if not m:
        return None
    n, u = int(m.group(1)), m.group(2)
    return n if u in ("year", "y") else n / 12 if u in ("month", "mo") else 0


def find(film, now_year=2026, extra_queries=()):
    """film: dict with title, original, year, directors, cast, studios, festivals (event names)."""
    titles = [t for t in dict.fromkeys([film["title"], film.get("original")]) if t]
    orig = film.get("original") if film.get("original") and norm(film["original"]) != norm(film["title"]) else None
    queries = [f'{film["title"]} {film.get("year") or ""} trailer']
    if orig:
        queries.append(f"{orig} trailer")
    if film.get("directors"):
        queries.append(f'{film["title"]} {film["directors"][0]} trailer')
    queries += list(extra_queries)
    seen, cands = set(), []
    for q in queries:
        for r in search(q)[:10]:
            if r["id"] not in seen:
                seen.add(r["id"])
                cands.append(r)

    best = None
    for c in cands:
        text = f'{c["title"]} {c["desc"]}'
        full = f'{text} {c["channel"]}'
        if not any(w in low(c["title"]) for w in TRAILERISH):
            continue
        if not any(title_in(t, c["title"]) for t in titles):
            continue
        # too old to be this film's trailer
        yrs = age_years(c["age"])
        if film.get("year") and yrs is not None and now_year - yrs < film["year"] - 1.2:
            continue
        ev = []
        for d in film.get("directors") or []:
            if has_name(d, full):
                ev.append(("director", d, 3))
                break
        for a in (film.get("cast") or [])[:6]:
            if has_name(a, text):
                ev.append(("actor", a, 2))
                break
        if orig:
            latin = bool(norm(orig))
            # a distinctive original title is proof; a short single word ("Vesna") is only a hint
            # idioms and short titles ("De Tal Palo", "Vesna") are only hints; long or non-Latin titles are proof
            strong = (not latin) or (len(norm(orig).split()) >= 2 and len(norm(orig)) >= 12) or len(norm(orig)) >= 12
            hit = (title_in(orig, full) and not title_in(film["title"], orig)) if latin else (orig in full)
            if hit:
                ev.append(("original title", orig, 2 if strong else 1))
        for s in film.get("studios") or []:
            if len(norm(s)) >= 5 and norm(s) in norm(full):
                ev.append(("producer", s, 2))
                break
        ch = low(c["channel"])
        if any(w in ch for w in FEST_CHANNEL_WORDS):
            for fe in film.get("festivals") or []:
                key = [w for w in norm(fe).split() if len(w) >= 5 and w not in ("international", "festival", "awards", "film", "cinema")]
                if key and any(k in norm(c["channel"]) or k in norm(c["title"]) for k in key):
                    ev.append(("festival channel", c["channel"], 2))
                    break
        if sum(w for _, _, w in ev) < 2:  # needs at least one strong signal (or two weak ones)
            continue
        # a festival channel alone isn't enough unless the film's title stands on its own in the video title
        if all(k == "festival channel" for k, _, _ in ev) and not any(standalone(t, c["title"]) for t in titles):
            continue
        score = sum(w for _, _, w in ev) + (1 if "official" in low(c["title"]) else 0) + (0.5 if "trailer" in low(c["title"]) else 0)
        if best is None or score > best[0]:
            best = (score, c, ev)
    if not best:
        return None
    _, c, ev = best
    return {"id": c["id"], "title": c["title"], "channel": c["channel"], "evidence": [f"{k}: {v}" for k, v, _ in ev]}
