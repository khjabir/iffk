"""Enrich scraped IFFK films with MUBI, IMDb, JustWatch (India), Letterboxd, Wikidata and YouTube data.

Every external match is scored against hints (titles, year, director, country, homage actor)
and rejected when the evidence is weak, so a wrong film is never attached silently.
"""
import json, re, os, sys, time, gzip, html, hashlib, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from unidecode import unidecode
from rapidfuzz import fuzz
import pycountry

ROOT = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(ROOT, "raw", "ecache")
os.makedirs(CACHE, exist_ok=True)
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"
LOG = open(os.path.join(ROOT, "enrich.log"), "a")
_OV = os.path.join(ROOT, "..", "..", "data", "overrides.json")
OVERRIDES = {k: v for k, v in (json.load(open(_OV)) if os.path.exists(_OV) else {}).items() if not k.startswith("_")}


def log(*a):
    print(*a, file=LOG, flush=True)


def http(url, data=None, headers=None, cache=True, tries=4):
    key = hashlib.md5((url + (data or "")).encode()).hexdigest()
    p = os.path.join(CACHE, key)
    if cache and os.path.exists(p):
        s = open(p, encoding="utf-8").read()
        return None if s == "__NONE__" else s
    h = {"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"}
    h.update(headers or {})
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data.encode() if data else None, headers=h)
            r = urllib.request.urlopen(req, timeout=40)
            s = r.read().decode("utf-8", "replace")
            if r.geturl() != url:
                s = "<!--FINAL_URL:" + r.geturl() + "-->" + s
            open(p, "w", encoding="utf-8").write(s)
            return s
        except urllib.error.HTTPError as e:
            if e.code in (404, 410, 400):
                open(p, "w").write("__NONE__")
                return None
            log("HTTP", e.code, url)
            time.sleep(3 * (i + 1) + (10 if e.code == 429 else 0))
        except Exception as e:
            log("ERR", e, url)
            time.sleep(3 * (i + 1))
    return None


def jget(url, **kw):
    s = http(url, **kw)
    try:
        return json.loads(s) if s else None
    except Exception:
        return None


# ---------------- normalisation helpers ----------------
def norm(s):
    s = unidecode(html.unescape(s or "")).lower()
    s = s.replace("&", " and ")
    s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    s = re.sub(r"\b(the|a|an|la|le|les|el|il|der|die|das)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def title_sim(a_list, b_list):
    best = 0
    for a in a_list:
        for b in b_list:
            if not a or not b:
                continue
            na, nb = norm(a), norm(b)
            if not na or not nb:
                continue
            if na == nb:
                return 100
            best = max(best, fuzz.ratio(na, nb), fuzz.token_sort_ratio(na, nb) - 3)
    return best


def surname_match(names_a, names_b):
    """True if any person in a matches any in b (by normalised full name or last token)."""
    A = [norm(n) for n in names_a if n]
    B = [norm(n) for n in names_b if n]
    for a in A:
        for b in B:
            if not a or not b:
                continue
            if a == b or fuzz.token_set_ratio(a, b) >= 90:
                return True
            ta, tb = a.split(), b.split()
            if ta and tb and len(ta[-1]) > 3 and ta[-1] == tb[-1]:
                return True
            # Asian name order
            if ta and tb and len(ta[0]) > 2 and (ta[0] == tb[-1] or ta[-1] == tb[0]) and fuzz.token_set_ratio(a, b) >= 70:
                return True
    return False


CMAP = {"ussr": "Soviet Union", "soviet union": "Soviet Union", "hongkong": "Hong Kong", "hong kong": "Hong Kong",
        "us": "United States", "usa": "United States", "united states of america": "United States", "uk": "United Kingdom",
        "state of palestine": "Palestine", "palestine": "Palestine", "czech republic": "Czechia", "russian federation": "Russia",
        "korea, republic of": "South Korea", "south korea": "South Korea", "republic of korea": "South Korea", "taiwan": "Taiwan",
        "taiwan, province of china": "Taiwan", "iran, islamic republic of": "Iran", "turkiye": "Turkey", "türkiye": "Turkey",
        "viet nam": "Vietnam", "east germany": "East Germany", "west germany": "Germany", "yugoslavia": "Yugoslavia",
        "uae": "United Arab Emirates", "bolivia, plurinational state of": "Bolivia", "venezuela, bolivarian republic of": "Venezuela",
        "macedonia": "North Macedonia", "kosovo": "Kosovo", "syrian arab republic": "Syria", "moldova, republic of": "Moldova",
        "tanzania, united republic of": "Tanzania", "lao people's democratic republic": "Laos", "congo, the democratic republic of the": "DR Congo",
        "democratic republic of the congo": "DR Congo", "cote d'ivoire": "Ivory Coast", "côte d'ivoire": "Ivory Coast", "netherland": "Netherlands", "columbia": "Colombia", "czhezia": "Czechia", "democratic republic of congo": "DR Congo", "korea": "South Korea"}


def country_name(c):
    c = (c or "").strip().strip(".")
    if not c:
        return None
    k = c.lower().replace("-", " ")
    if k in CMAP:
        return CMAP[k]
    try:
        if len(c) == 2:
            n = pycountry.countries.get(alpha_2=c.upper())
            if n:
                return CMAP.get(n.name.lower(), getattr(n, "common_name", None) or n.name)
        n = pycountry.countries.lookup(c)
        return CMAP.get(n.name.lower(), getattr(n, "common_name", None) or n.name)
    except Exception:
        return c.title() if c.islower() else c


def split_list(s):
    return [x.strip() for x in re.split(r",|/|\band\b|&|\|", s or "") if x.strip()]


# ---------------- hints ----------------
NEW_CATS = ["World Cinema", "International Competition", "Indian Cinema Now", "Malayalam Cinema Today", "Critics Discovery",
            "Festival Winners", "Kaleidoscope", "Latin America", "Africa", "Arabian Tales", "ASEAN", "American Independent",
            "Country Focus", "Kinetic Reveries", "Horror Flicks", "IFFK+", "Special Screening", "Films From North East",
            "Jury Films"]
DIRECTOR_CATS = {"Almodóvar": ["Pedro Almodóvar"], "Andrzej Wajda": ["Andrzej Wajda"], "Céline Sciamma": ["Céline Sciamma"],
                 "Lifetime Achievement Award": ["Mohsen Makhmalbaf"], "Makhmalbafs": ["Mohsen Makhmalbaf", "Samira Makhmalbaf", "Hana Makhmalbaf", "Marzieh Meshkini", "Maysam Makhmalbaf"],
                 "Shahrbanoo Sadat": ["Shahrbanoo Sadat"], "Aribam Shyam Sharma": ["Aribam Syam Sharma", "Aribam Shyam Sharma"],
                 "Dan Wolman": ["Dan Wolman", "Mahnaz Mohammadi"], "Tony Gatlif": ["Tony Gatlif"], "Buster Keaton": ["Buster Keaton", "Clyde Bruckman"]}
CAST_CATS = {"Brigitte Bardot": "Brigitte Bardot", "Catherine O'Hara": "Catherine O'Hara", "Patrick Stewart": "Patrick Stewart",
             "Nana Patekar": "Nana Patekar", "Salim Kumar": "Salim Kumar", "Sreenivasan": "Sreenivasan", "Prem Nazir": "Prem Nazir",
             "Miss Kumari": "Miss Kumari", "R Sarath": None, "Singeetham": None}


def hints_for(f):
    cat = f["primaryCategory"] or ""
    h = {"titles": [t for t in {f["title"], f["originalTitle"], (f.get("heading") or "").split(" / ")[-1]} if t],
         "year": int(f["year"]) if (f.get("year") or "").isdigit() else None,
         "directors": [d["name"] for d in f.get("directors") or [] for d in [d]],
         "countries": [country_name(c) for c in split_list(f.get("country"))],
         "cast": None, "new": any(c in cat for c in NEW_CATS), "dirhint": []}
    # IFFK sometimes stores several directors in one string
    h["directors"] = [n for d in h["directors"] for n in split_list(d)]
    for k, v in DIRECTOR_CATS.items():
        if k in cat:
            h["dirhint"] = v
    for k, v in CAST_CATS.items():
        if k in cat and v:
            h["cast"] = v
    if f.get("cast"):
        h["castlist"] = split_list(f["cast"])[:6]
    return h


def year_score(h, y):
    if not y:
        return 0
    if h["year"]:
        d = abs(h["year"] - y)
        return 25 if d == 0 else 15 if d == 1 else -10 if d == 2 else -40
    if h["new"]:
        return 15 if y >= 2024 else 0 if y >= 2022 else -40
    return 0


def score(h, titles, year, directors, countries, cast=None):
    ts = title_sim(h["titles"], titles)
    if ts < 80:
        return -100, {}
    s = (ts - 80) * 1.5  # 0..30
    why = {"title": ts}
    s += year_score(h, year)
    why["year"] = year
    known_dirs = h["directors"] or h["dirhint"]
    if known_dirs and directors:
        if surname_match(known_dirs, directors):
            s += 45
            why["dir"] = "match"
        else:
            s -= 60 if h["directors"] else 35
            why["dir"] = "MISMATCH"
    if countries and h["countries"]:
        hc = {c.lower() for c in h["countries"] if c}
        cc = {c.lower() for c in countries if c}
        if hc & cc:
            s += 20
            why["country"] = "match"
        else:
            s -= 15
            why["country"] = "mismatch"
    if h.get("cast") and cast is not None:
        if surname_match([h["cast"]], cast):
            s += 40
            why["cast"] = "match"
        else:
            s -= 30
    return s, why


# ---------------- sources ----------------
MUBI_H = {"CLIENT": "web", "CLIENT-COUNTRY": "IN", "Accept": "application/json"}


def mubi_search(q):
    d = jget("https://api.mubi.com/v4/search/films?" + urllib.parse.urlencode({"query": q, "page": 1, "per_page": 12}), headers=MUBI_H)
    return (d or {}).get("films") or []


def best_mubi(h):
    cands = {}
    for t in h["titles"][:3]:
        for c in mubi_search(t):
            cands[c["id"]] = c
    ranked = []
    for c in cands.values():
        s, why = score(h, [c.get("title"), c.get("original_title")], c.get("year"),
                       [d["name"] for d in c.get("directors") or []], [country_name(x) for x in c.get("historic_countries") or []])
        ranked.append((s, c, why))
    ranked.sort(key=lambda x: -x[0])
    for s, c, why in ranked[:5]:
        if s < 25:
            break
        if why.get("country") == "mismatch" and why.get("dir") != "match":
            continue
        if h.get("cast"):
            cm = jget(f"https://api.mubi.com/v4/films/{c['id']}/cast_members?per_page=40", headers=MUBI_H) or {}
            names = [x["name"] for x in cm.get("cast_members") or []]
            if not surname_match([h["cast"]], names):
                continue
            why["cast"] = "match"
        return (s, c, why)
    return None


def imdb_suggest(q):
    q2 = re.sub(r"\s+", "_", unidecode(q).lower().strip())
    q2 = re.sub(r"[^a-z0-9_]", "", q2)[:60]
    if not q2:
        return []
    d = jget(f"https://v2.sg.media-imdb.com/suggestion/{q2[0]}/{urllib.parse.quote(q2)}.json")
    return [x for x in (d or {}).get("d", []) if str(x.get("id", "")).startswith("tt") and x.get("qid") in ("movie", "tvMovie", "short", "video", "tvMiniSeries", "tvSpecial")]


JWQ = """query($f:TitleFilter){popularTitles(country:IN,first:8,filter:$f){edges{node{id objectType
content(country:IN,language:"en"){title originalTitle originalReleaseYear runtime ageCertification shortDescription fullPath posterUrl
backdrops{backdropUrl} genres{translation(language:"en")} productionCountries externalIds{imdbId tmdbId}
scoring{imdbScore imdbVotes tmdbScore tomatoMeter certifiedFresh jwRating} clips{externalId provider name} credits{role name characterName}}
offersIN: offers(country:IN,platform:WEB){monetizationType presentationType standardWebURL package{clearName icon technicalName}}
offersUS: offers(country:US,platform:WEB){monetizationType standardWebURL package{clearName technicalName}}
offersGB: offers(country:GB,platform:WEB){monetizationType standardWebURL package{clearName technicalName}}}}}}"""


def jw_search(q):
    body = json.dumps({"query": JWQ, "variables": {"f": {"searchQuery": q, "objectTypes": ["MOVIE", "SHOW"]}}})
    d = jget("https://apis.justwatch.com/graphql", data=body, headers={"content-type": "application/json"})
    try:
        return [e["node"] for e in d["data"]["popularTitles"]["edges"]]
    except Exception:
        return []


def best_jw(h, imdb_id):
    cands = {}
    for t in h["titles"][:2]:
        for n in jw_search(t):
            cands[n["id"]] = n
    if imdb_id:
        for n in cands.values():
            if (n["content"].get("externalIds") or {}).get("imdbId") == imdb_id:
                return (999, n, {"by": "imdb"})
    best = None
    for n in cands.values():
        c = n["content"]
        s, why = score(h, [c.get("title"), c.get("originalTitle")], c.get("originalReleaseYear"),
                       [x["name"] for x in c.get("credits") or [] if x["role"] == "DIRECTOR"],
                       [country_name(x) for x in c.get("productionCountries") or []],
                       [x["name"] for x in c.get("credits") or [] if x["role"] == "ACTOR"])
        if best is None or s > best[0]:
            best = (s, n, why)
    if best and best[0] >= 40 and (imdb_id is None):
        return best
    return None


def letterboxd(imdb_id=None, tmdb_id=None):
    url, s = None, None
    for u in ([f"https://letterboxd.com/imdb/{imdb_id}/"] if imdb_id else []) + ([f"https://letterboxd.com/tmdb/{tmdb_id}/"] if tmdb_id else []):
        s = http(u)
        if s and "FINAL_URL:https://letterboxd.com/film/" in s[:200]:
            url = re.search(r"FINAL_URL:(\S+?)-->", s).group(1)
            break
        s = None
    if not s:
        return None
    out = {"url": url}
    m = re.search(r'<script type="application/ld\+json">\s*(?:/\*.*?\*/)?\s*(\{.*?\})\s*(?:/\*.*?\*/)?\s*</script>', s, re.S)
    if m:
        try:
            ld = json.loads(m.group(1))
            ar = ld.get("aggregateRating") or {}
            out["rating"] = ar.get("ratingValue")
            out["ratingCount"] = ar.get("ratingCount")
            out["directors"] = [d["name"] for d in ld.get("director") or []]
            out["cast"] = [a["name"] for a in ld.get("actor") or []][:15]
            out["genres"] = ld.get("genre") or []
            out["countries"] = [c.get("name") for c in ld.get("countryOfOrigin") or []]
            out["poster"] = ld.get("image")
            out["year"] = (ld.get("releasedEvent") or [{}])[0].get("startDate")
            out["title"] = ld.get("name")
            out["companies"] = [c.get("name") for c in ld.get("productionCompany") or [] if c.get("name")][:8]
        except Exception as e:
            log("lb ld", e)
    m = re.search(r"(\d+)&nbsp;mins", s)
    out["runtime"] = int(m.group(1)) if m else None
    out["genres2"] = list(dict.fromkeys(re.findall(r'href="/films/genre/([^/]+)/', s)))
    out["themes"] = [t.replace("-", " ") for t in dict.fromkeys(re.findall(r'href="/films/(?:theme|mini-theme|nanogenre)/([^/]+)/', s))][:8]
    out["languages"] = list(dict.fromkeys(re.findall(r'href="/films/language/([^/]+)/', s)))
    out["studios"] = list(dict.fromkeys(re.findall(r'href="/studio/[^/]+/">([^<]+)<', s)))[:5]
    m = re.search(r'youtube\.com/embed/([\w-]{11})', s)
    out["trailer"] = m.group(1) if m else None
    m = re.search(r'data-tmdb-id="(\d+)"', s)
    out["tmdbId"] = m.group(1) if m else None
    crew = {}
    for role, names in re.findall(r'<h3><span class="crewrole -full">([^<]+)</span>.*?</h3>\s*<div class="text-sluglist">(.*?)</div>', s, re.S):
        crew[html.unescape(role.strip())] = [html.unescape(n) for n in re.findall(r'class="text-slug">([^<]+)<', names)]
    out["crew"] = crew
    m = re.search(r'<meta name="twitter:data2" content="([^"]+)"', s)
    return out


OK_NEAR = {"official", "trailer", "teaser", "clip", "first", "look", "movie", "film", "new", "international", "hd", "4k", "full",
           "exclusive", "promo", "tiff", "biff", "sgiff", "iffr", "iffk", "venice", "cannes", "berlinale", "sundance", "subtitled", "english", "subs",
           "us", "uk", "festival", "cinematic", "final", "red", "band", "1", "2", "3", "i", "ii", "release", "the"}


def phrase_ok(t, vt, year):
    """Title must be a standalone phrase in the video title, surrounded only by trailer-ish words."""
    nt, nv = norm(t), norm(vt)
    if len(nt) < 3:
        return False
    m = re.search(r"(?:^| )" + re.escape(nt) + r"(?: |$)", nv)
    if not m:
        return False
    before = nv[:m.start()].split()
    after = nv[m.end():].split()
    def fine(w):
        return w in OK_NEAR or re.fullmatch(r"(19|20)\d\d", w) or re.fullmatch(r"[a-z]*\d{4}", w)
    if before and not fine(before[-1]):
        return False
    if after and not fine(after[0]):
        return False
    yrs = [int(y) for y in re.findall(r"\b(19\d\d|20\d\d)\b", vt)]
    if year and yrs and all(abs(y - year) > 1 for y in yrs):
        return False
    return True


def youtube_trailer(h, year):
    q = f"{h['titles'][0]} {year or ''} trailer"
    s = http("https://www.youtube.com/results?" + urllib.parse.urlencode({"search_query": q}), headers={"Accept-Language": "en"})
    if not s:
        return None
    for vid, title in re.findall(r'"videoRenderer":\{"videoId":"([\w-]{11})".*?"title":\{"runs":\[\{"text":"(.*?)"\}', s)[:6]:
        vt = json.loads('"' + title + '"')
        t = norm(vt)
        if not any(w in t.split() for w in ("trailer", "teaser", "clip")):
            continue
        ok_titles = [x for x in h["titles"] if phrase_ok(x, vt, year)]
        if not ok_titles:
            continue
        # one-word titles are too generic: need the year or a different original title too
        if all(len(norm(x).split()) <= 1 for x in ok_titles):
            others = [x for x in h["titles"] if norm(x) not in {norm(o) for o in ok_titles} and norm(x)]
            has_year = year and str(year) in vt
            has_orig = any(phrase_ok(o, vt, year) or norm(o) in t for o in others) or any(o in vt for o in h["titles"] if not norm(o))
            if not (has_year or has_orig):
                continue
        return {"id": vid, "title": vt}
    return None


# ---------------- per-film pipeline ----------------
def enrich(f):
    h = hints_for(f)
    e = {"matchLog": {}}
    ov = OVERRIDES.get(f["id"]) or {}
    forced, forced_lb = None, None
    if ov.get("imdb"):
        sug = next((c for c in imdb_suggest(ov["imdb"]) if c["id"] == ov["imdb"]), {"id": ov["imdb"]})
        forced_lb = letterboxd(ov["imdb"])
        forced = (999, sug, {"by": "override"})
        # the confirmed record's title, year and director become hints for MUBI and JustWatch
        if sug.get("l"):
            h["titles"] = list(dict.fromkeys(h["titles"] + [sug["l"]]))
        if sug.get("y"):
            h["year"] = sug["y"]
        if forced_lb and forced_lb.get("directors"):
            h["directors"] = forced_lb["directors"]
    facts = ov.get("facts") or {}  # hand-checked details: the strongest hints there are
    if facts.get("directors"):
        h["directors"] = facts["directors"]
    if facts.get("year"):
        h["year"] = facts["year"]
    no_imdb = ov.get("imdb") == ""  # an override of "" says IMDb has no record of this film: never take a title-only guess
    # 1. MUBI
    mb = best_mubi(h)
    if mb:
        e["mubi"] = mb[1]
        e["matchLog"]["mubi"] = {"score": mb[0], **mb[2]}
        if not h["year"] and mb[1].get("year"):
            h["year_mubi"] = mb[1]["year"]
    year = h["year"] or h.get("year_mubi")
    dirs = h["directors"] or [d["name"] for d in (mb[1].get("directors") or [])] if mb else h["directors"]
    # 2. IMDb
    hh = dict(h, year=year, directors=dirs or h["directors"])
    ranked, seen = [], set()
    for t in h["titles"][:3]:
        for c in imdb_suggest(t):
            if c["id"] in seen:
                continue
            seen.add(c["id"])
            stars = split_list(c.get("s", ""))
            sc, why = score(dict(hh, directors=[], dirhint=[], cast=None), [c.get("l")], c.get("y"), [], [], None)
            if h.get("cast") and stars and surname_match([h["cast"]], stars):
                sc += 40
                why["cast"] = "match"
            if h.get("castlist") and stars and surname_match(h["castlist"], stars):
                sc += 30
                why["castlist"] = "match"
            ranked.append((sc, c, why))
    ranked.sort(key=lambda x: -x[0])
    known = h["directors"] or h["dirhint"] or ([d["name"] for d in mb[1].get("directors") or []] if mb else [])

    def verify(lb):
        """None = cannot tell, True = consistent, False = contradicts hints"""
        if not lb:
            return None
        if known and lb.get("directors"):
            return surname_match(known, lb["directors"])
        if h.get("cast") and lb.get("cast"):
            return surname_match([h["cast"]], lb["cast"])
        if h["countries"] and lb.get("countries"):
            return bool({c.lower() for c in h["countries"] if c} & {country_name(c).lower() for c in lb["countries"] if c})
        return None

    chosen, lb = (forced, forced_lb) if forced else (None, None)
    for i, (sc, c, why) in enumerate([] if (forced or no_imdb) else ranked[:4]):
        need = 20 if (year or h.get("cast") or "castlist" in why) else 30
        if sc < need:
            break
        cand_lb = letterboxd(c["id"])
        v = verify(cand_lb)
        if v is False:
            log("reject imdb cand", f["title"], c["id"], c.get("l"), c.get("y"))
            continue
        if v is None and i > 0:
            continue
        chosen, lb = (sc, c, dict(why, verified=v)), cand_lb
        break
    # 3. JustWatch
    jw = best_jw(hh, chosen[1]["id"] if chosen else None)
    if jw and not chosen:
        jwimdb = None if no_imdb else (jw[1]["content"].get("externalIds") or {}).get("imdbId")
        tm = (jw[1]["content"].get("externalIds") or {}).get("tmdbId")
        cand_lb = letterboxd(jwimdb, tm)
        if verify(cand_lb) is False:
            jw = None
        else:
            lb = cand_lb
            if jwimdb:
                chosen = (50, {"id": jwimdb, "l": jw[1]["content"]["title"], "y": jw[1]["content"].get("originalReleaseYear")}, {"by": "jw"})
    if jw:
        e["jw"] = jw[1]
        e["matchLog"]["jw"] = {"score": jw[0], **jw[2]}
    if chosen:
        e["imdb"] = chosen[1]
        e["matchLog"]["imdb"] = {"score": chosen[0], **chosen[2]}
    if not lb and jw:
        lb = letterboxd(None, (jw[1]["content"].get("externalIds") or {}).get("tmdbId"))
        if verify(lb) is False:
            lb = None
    if lb:
        e["letterboxd"] = lb
        e["matchLog"]["lb"] = lb["url"]
        # MUBI matched without a director check -> make sure it agrees with Letterboxd
        if mb and not (h["directors"] or h["dirhint"]) and lb.get("directors") and mb[1].get("directors") \
                and not surname_match(lb["directors"], [d["name"] for d in mb[1]["directors"]]):
            log("MUBI/LB director disagree -> drop mubi", f["title"])
            e.pop("mubi"); e["matchLog"].pop("mubi", None); mb = None
    # 5. MUBI details
    if mb:
        mid = mb[1]["id"]
        e["mubiEvents"] = jget(f"https://api.mubi.com/v4/films/{mid}/industry_event_entries", headers=MUBI_H) or []
        cr = jget(f"https://api.mubi.com/v4/films/{mid}/critic_reviews", headers=MUBI_H) or {}
        e["mubiCritics"] = [{"url": r.get("url"), "rating": r.get("rating"), "date": r.get("review_date"),
                             "publication": (r.get("critic_publication") or {}).get("name"),
                             "critic": (r.get("critics") or [{}])[0].get("name")} for r in cr.get("critic_reviews") or [] if not r.get("dead_link")]
        cm = jget(f"https://api.mubi.com/v4/films/{mid}/cast_members?per_page=40", headers=MUBI_H) or {}
        e["mubiCast"] = [{"name": c["name"], "credits": [x["credit"] for x in c.get("credits") or []], "image": c.get("image_url")}
                         for c in cm.get("cast_members") or []]
    # 6. trailer fallback
    has_trailer = (mb and mb[1].get("trailer_url")) or (e.get("jw") and any(c.get("provider") == "YOUTUBE" for c in e["jw"]["content"].get("clips") or [])) or (lb and lb.get("trailer"))
    if not has_trailer:
        yr = year or (chosen[1].get("y") if chosen else None) or (int(str(lb.get("year"))[:4]) if lb and str(lb.get("year") or "")[:4].isdigit() else None)
        # only accept a YouTube video with evidence it is this film (director, cast, original title, producer, festival channel)
        import trailers
        mbdirs = [d["name"] for d in (mb[1].get("directors") or [])] if mb else []
        film = {
            "title": forced[1]["l"] if forced and forced[1].get("l") else h["titles"][0],
            "original": f.get("originalTitle"),
            "year": yr,
            "directors": list(dict.fromkeys((h["directors"] or []) + (h["dirhint"] or []) + ((lb or {}).get("directors") or []) + mbdirs)),
            "cast": list(dict.fromkeys((h.get("castlist") or []) + ((lb or {}).get("cast") or [])))[:8],
            "studios": (lb or {}).get("companies") or [],
            "festivals": list({x["industry_event"]["name"] for x in e.get("mubiEvents") or []}),
        }
        yt = trailers.find(film)
        if yt:
            e["youtube"] = yt
    if "trailer" in ov:  # overrides can pin a YouTube id, or set "" to show no trailer
        e.pop("youtube", None)
        if ov["trailer"]:
            e["youtube"] = {"id": ov["trailer"], "title": "Chosen manually"}
    log(f["title"], "|", json.dumps(e["matchLog"], ensure_ascii=False))
    return f["id"], e


if __name__ == "__main__":
    data = json.load(open(os.path.join(ROOT, "iffk_raw.json")))
    films = data["films"]
    only = sys.argv[1:]
    merge = bool(only) and only[0] == "--ids"
    if merge:  # re-enrich just these IFFK ids (default: every film in overrides.json) and merge into enriched.json
        ids = set(only[1:]) or set(OVERRIDES)
        films = [f for f in films if f["id"] in ids]
    elif only:
        films = [f for f in films if any(o.lower() in f["title"].lower() for o in only)]
    with ThreadPoolExecutor(6) as ex:
        res = dict(ex.map(enrich, films))
    out = os.path.join(ROOT, "enriched.json" if (not only or merge) else "enriched_test.json")
    if merge:
        res = {**json.load(open(out)), **res}
    json.dump(res, open(out, "w"), ensure_ascii=False)
    print("enriched", len(res), "->", out)
