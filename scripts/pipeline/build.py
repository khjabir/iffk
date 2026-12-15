"""Merge iffk_raw.json + enriched.json + extra.json into the app dataset (films.json)."""
import json, re, os, html, sys, urllib.parse, datetime
from collections import Counter
from unidecode import unidecode
import pycountry, pycountry_convert as pcc
sys.path.insert(0, os.path.dirname(__file__))
from enrich import country_name, split_list, surname_match, norm

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "films.json")
raw = json.load(open(os.path.join(ROOT, "iffk_raw.json")))
E = json.load(open(os.path.join(ROOT, "enriched.json")))
X = json.load(open(os.path.join(ROOT, "extra.json")))
_RT = os.path.join(ROOT, "..", "..", "data", "runtimes.json")  # running times no source had, filled in by hand (keyed by IFFK id)
RUNTIMES = {k: v for k, v in (json.load(open(_RT)) if os.path.exists(_RT) else {}).items() if not k.startswith("_")}
_OV = os.path.join(ROOT, "..", "..", "data", "overrides.json")  # hand corrections, keyed by IFFK id
FACTS = {k: v["facts"] for k, v in (json.load(open(_OV)) if os.path.exists(_OV) else {}).items() if not k.startswith("_") and v.get("facts")}


def slugify(s):
    s = re.sub(r"[^a-z0-9]+", "-", unidecode(s).lower()).strip("-")
    return s[:60] or "film"


_IMG_CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "raw", "img")


def is_portrait(url):
    """True when the image is clearly taller than wide (a real poster). Uses the image cache shared with optimize_images.py."""
    import hashlib, io, urllib.request
    from PIL import Image
    p = os.path.join(_IMG_CACHE, hashlib.sha1(url.encode()).hexdigest()[:16])
    try:
        if not os.path.exists(p):
            os.makedirs(_IMG_CACHE, exist_ok=True)
            b = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read()
            open(p, "wb").write(b)
        w, h = Image.open(p).size
        return h / w >= 1.25
    except Exception:
        return True  # can't tell: keep the festival's own image


SECTION_GROUPS = [
    ("Competition", ["International Competition"]),
    ("Indian & Malayalam", ["Indian Cinema Now", "Malayalam Cinema Today", "Critics Discovery", "Kaleidoscope", "Films From North East"]),
    ("World Panorama", ["World Cinema", "Festival Winners", "Latin America", "Africa", "Arabian Tales", "ASEAN", "American Independent", "Country Focus", "IFFK+", "She Cinema", "Special Screening", "Jury Films"]),
    ("Genre Strands", ["Kinetic Reveries", "Horror Flicks"]),
    ("Masters & Awards", ["Lifetime Achievement", "Spirit of Cinema", "Makhmalbafs", "Contemporary Filmmakers", "Gaze of Becoming"]),
    ("Retrospectives & Classics", ["Retrospective", "Andrzej Wajda", "Russian Classics", "Restored Classics", "Aribam Shyam Sharma", "Centenary", "Prem Nazir", "Miss Kumari"]),
    ("Homages", ["Homage"]),
]


def section_group(name):
    for g, keys in SECTION_GROUPS:
        if any(k.lower() in name.lower() for k in keys):
            return g
    return "Other"


def continent(c):
    special = {"Soviet Union": "Europe", "East Germany": "Europe", "Yugoslavia": "Europe", "Kosovo": "Europe", "Palestine": "Asia",
               "Taiwan": "Asia", "Hong Kong": "Asia", "Turkey": "Asia", "Russia": "Europe", "Georgia": "Asia", "Cyprus": "Europe",
               "DR Congo": "Africa", "Ivory Coast": "Africa", "Puerto Rico": "Latin America"}
    if c in special:
        return special[c]
    try:
        a2 = pycountry.countries.lookup(c).alpha_2
        code = pcc.country_alpha2_to_continent_code(a2)
        if code in ("SA",) or (code == "NA" and a2 not in ("US", "CA")):
            return "Latin America"
        return {"AS": "Asia", "EU": "Europe", "AF": "Africa", "NA": "North America", "OC": "Oceania"}[code]
    except Exception:
        return "Other"


ASIA_SUB = {"India": "South Asia", "Bangladesh": "South Asia", "Nepal": "South Asia", "Sri Lanka": "South Asia", "Pakistan": "South Asia",
            "Afghanistan": "South Asia", "Iran": "Middle East", "Iraq": "Middle East", "Israel": "Middle East", "Lebanon": "Middle East",
            "Palestine": "Middle East", "Jordan": "Middle East", "Saudi Arabia": "Middle East", "Qatar": "Middle East", "Syria": "Middle East",
            "United Arab Emirates": "Middle East", "Turkey": "Middle East", "Egypt": "Middle East", "Tunisia": "Africa",
            "China": "East Asia", "Japan": "East Asia", "South Korea": "East Asia", "Taiwan": "East Asia", "Hong Kong": "East Asia", "Mongolia": "East Asia",
            "Thailand": "Southeast Asia", "Indonesia": "Southeast Asia", "Malaysia": "Southeast Asia", "Philippines": "Southeast Asia",
            "Vietnam": "Southeast Asia", "Singapore": "Southeast Asia", "Myanmar": "Southeast Asia", "Cambodia": "Southeast Asia", "Laos": "Southeast Asia",
            "Kazakhstan": "Central Asia", "Uzbekistan": "Central Asia", "Kyrgyzstan": "Central Asia", "Tajikistan": "Central Asia", "Georgia": "Caucasus",
            "Armenia": "Caucasus", "Azerbaijan": "Caucasus"}


def region(c):
    if c in ASIA_SUB:
        return ASIA_SUB[c]
    return continent(c)


def parse_crew(text):
    out = []
    if not text:
        return out
    for line in re.split(r"\n|;", text):
        m = re.match(r"\s*([A-Za-z .&/()'-]{2,40}?)\s*[:\-–]\s*(.+)", line)
        if m:
            out.append({"role": m.group(1).strip().rstrip("."), "names": split_list(m.group(2))})
        elif line.strip():
            out.append({"role": "Crew", "names": split_list(line)})
    return out


def imdb_img(u, w=500):
    if not u:
        return None
    return re.sub(r"\._V1_.*?\.jpg$", f"._V1_QL80_UX{w}_.jpg", u)


def jw_img(u, profile="s592"):
    if not u:
        return None
    return "https://images.justwatch.com" + u.replace("{profile}", profile).replace("{format}", "jpg")


def bucket_runtime(m):
    if not m:
        return "Unknown"
    if m < 60: return "Under 60 min"
    if m <= 90: return "60–90 min"
    if m <= 120: return "90–120 min"
    if m <= 150: return "2–2.5 hours"
    return "Over 2.5 hours"


GENRE_FIX = {"science-fiction": "Science Fiction", "sci fi": "Science Fiction", "sci-fi": "Science Fiction", "tv-movie": "TV Movie",
             "documentary film": "Documentary", "drama film": "Drama", "comedy film": "Comedy", "romance film": "Romance",
             "war film": "War", "biographical film": "Biography", "horror film": "Horror", "animated film": "Animation",
             "musical film": "Music", "thriller film": "Thriller", "crime film": "Crime", "fantasy film": "Fantasy",
             "historical film": "History", "family film": "Family", "adventure film": "Adventure", "action film": "Action",
             "mystery film": "Mystery", "lgbt-related film": "LGBTQ+", "lgbtq-related film": "LGBTQ+", "coming-of-age film": "Coming of Age",
             "made for tv movie": "TV Movie", "reality tv": "Reality", "history": "History", "music": "Music", "western": "Western",
             "kids & family": "Family", "music & musical": "Music", "mystery & thriller": "Thriller", "action & adventure": "Action",
             "war & military": "War", "documentary": "Documentary", "romance": "Romance", "made for tv": "TV Movie", "sport": "Sport",
             "silent film": "Silent", "black-and-white film": "Black & White", "drama": "Drama", "comedy": "Comedy",
             "comedy-drama": "Comedy", "comedy drama": "Comedy", "film noir": "Noir", "erotic film": "Erotic", "short film": "Short",
             "experimental film": "Experimental", "avant-garde": "Experimental", "satire": "Comedy", "psychological thriller": "Thriller",
             "romantic comedy": "Romance", "melodrama": "Drama", "social drama": "Drama", "political film": "Political", "road movie": "Road Movie"}
GENRE_KEEP = {"Drama", "Comedy", "Romance", "Thriller", "Horror", "Documentary", "Animation", "Crime", "War", "History", "Music",
              "Fantasy", "Science Fiction", "Mystery", "Family", "Adventure", "Action", "Biography", "LGBTQ+", "Coming of Age", "Western",
              "Silent", "Black & White", "Noir", "Experimental", "Political", "Road Movie", "Sport", "Erotic", "Short"}


def fix_genre(g):
    k = g.strip().lower()
    g2 = GENRE_FIX.get(k) or g.strip().title()
    return g2 if g2 in GENRE_KEEP else None


def pg_level(india, mubi, mpa, warnings):
    """Return a coarse guidance label with source."""
    india = (india or "").upper().replace(" ", "")
    if india:
        if india == "A" or india.startswith("S"): return "18+", f"CBFC {india}"
        if "16" in india: return "16+", f"CBFC {india}"
        if "13" in india or india == "UA": return "13+", f"CBFC {india}"
        if "7" in india: return "7+", f"CBFC {india}"
        if india == "U": return "All ages", "CBFC U"
    for m in mpa or []:
        if "NC-17" in m or "X" == m.strip(): return "18+", "MPA " + m
        if m.strip().endswith("R") or "R rating" in m or m == "R": return "17+", "MPA R"
        if "PG-13" in m: return "13+", "MPA PG-13"
        if "PG" in m: return "Parental guidance", "MPA PG"
        if m.strip().startswith("G"): return "All ages", "MPA G"
    if mubi in ("MATURE", "ADULT"): return "18+", "MUBI Mature"
    if mubi == "CAUTION": return "13+", "MUBI Caution"
    if mubi == "GENERAL": return "All ages", "MUBI General"
    return "Not rated", None


# merge duplicate iffk listings (same title + section)
seen, films_raw = {}, []
for f in raw["films"]:
    k = (norm(f["title"]), f["primaryCategory"])
    if k in seen:
        continue
    seen[k] = f["id"]
    films_raw.append(f)

cat_by_id = {c["id"]: c for c in raw["categories"]}
REG_PATH = os.path.join(os.path.dirname(os.path.abspath(OUT)), "slug-registry.json")
REGISTRY = json.load(open(REG_PATH)) if os.path.exists(REG_PATH) else {}
if not REGISTRY and os.path.exists(OUT):  # first run: adopt the slugs already published
    REGISTRY = {x["iffkId"]: x["slug"] for x in json.load(open(OUT))["films"]}
CIRCUIT_SLUG = {}
EVENTS = {x["industry_event"]["slug"]: x["industry_event"] for v in E.values() for x in v.get("mubiEvents") or []}
out, slugs = [], Counter()
for f in films_raw:
    fx = FACTS.get(f["id"], {})
    if fx:
        f = dict(f)
        if fx.get("year"): f["year"] = str(fx["year"])
        if fx.get("directors"): f["directors"] = [{"name": n, "photo": None, "bio": None} for n in fx["directors"]]
        if fx.get("cast"): f["cast"] = ", ".join(fx["cast"])
        if fx.get("synopsis"): f["synopsis"] = fx["synopsis"]
        if fx.get("runtime"): f["durationText"] = f"{fx['runtime']} min"
    e = E.get(f["id"], {})
    mb, lb, jw = e.get("mubi") or {}, e.get("letterboxd") or {}, e.get("jw") or {}
    jc = jw.get("content") or {}
    im = e.get("imdb") or {}
    imdb_id = im.get("id")
    wd = X["wikidata"].get(imdb_id, {}) if imdb_id else {}
    ir = X["imdbRatings"].get(imdb_id) if imdb_id else None

    title = html.unescape(f["title"]).strip()
    orig = html.unescape(f["originalTitle"]).strip()
    year = int(f["year"]) if (f.get("year") or "").isdigit() else None
    year = year or mb.get("year") or (int(str(lb.get("year"))[:4]) if lb.get("year") and str(lb.get("year"))[:4].isdigit() else None) \
        or jc.get("originalReleaseYear") or im.get("y")

    countries = [country_name(c) for c in split_list(f.get("country"))]
    countries = [c for c in dict.fromkeys(countries) if c]
    LFIX = {"Farsi": "Persian", "Ukranian": "Ukrainian", "Mandarin Chinese": "Mandarin", "Miscellaneous": None}
    languages = [l.strip().title() if l.islower() else l.strip() for l in re.split(r",|/", f.get("language") or "") if l.strip()]
    languages = [x for x in dict.fromkeys(LFIX.get(l, l) for l in languages) if x]

    # people
    directors = [{"name": d["name"], "photo": d.get("photo") if d.get("photo") and "default" not in d["photo"] else None, "bio": d.get("bio")}
                 for d in f.get("directors") or []]
    # IFFK sometimes lists co-directors as one entry ("A, B" or "A & B"); split them so each name is its own director
    split = []
    for d in directors:
        names = [n.strip() for n in re.split(r",|\s&\s|\sand\s", d["name"]) if n.strip()]
        split += [d] if len(names) < 2 else [{"name": n, "photo": None, "bio": None} for n in names]
    NAMEFIX = {"Xie Fie": "Xie Fei"}  # typos on iffk.in
    for d in split:
        d["name"] = NAMEFIX.get(d["name"], d["name"])
    directors = split
    if not directors:
        names = [d["name"] for d in mb.get("directors") or []] or lb.get("directors") or [c["name"] for c in jc.get("credits") or [] if c["role"] == "DIRECTOR"]
        if not names:
            names = [n for n in ["Pedro Almodóvar"] if "Almodóvar" in f["primaryCategory"]]
        directors = [{"name": n, "photo": None, "bio": None} for n in names]
    mubi_people = {c["name"]: c for c in e.get("mubiCast") or []}
    for d in directors:
        mp = mubi_people.get(d["name"])
        if mp and not d["photo"] and mp.get("image") and "default" not in (mp.get("image") or ""):
            d["photo"] = mp["image"]

    cast = split_list(f.get("cast")) if f.get("cast") else (lb.get("cast") or [c["name"] for c in e.get("mubiCast") or [] if "Cast" in c["credits"]] or
                                                          [c["name"] for c in jc.get("credits") or [] if c["role"] == "ACTOR"])
    cast = [c for c in dict.fromkeys(cast)][:14]

    crew = parse_crew(f.get("crew"))
    have = {c["role"].lower() for c in crew}
    for role, names in (lb.get("crew") or {}).items():
        if role.lower() not in have and role not in ("Director", "Directors") and names:
            crew.append({"role": role, "names": names[:6]})
            have.add(role.lower())
    producers = split_list(f.get("producer")) if f.get("producer") else [n for c in crew if c["role"].lower().startswith("producer") for n in c["names"]][:4]
    writers = split_list(f.get("writer")) if f.get("writer") else [n for c in crew if c["role"].lower() in ("writer", "writers", "screenplay") for n in c["names"]][:4]
    crew = [c for c in crew if c["role"].lower() not in ("producer", "producers", "writer", "writers")]

    # synopsis
    syn, syn_src = f.get("synopsis"), ((fx.get("synopsisSource") or "festival press") if fx.get("synopsis") else "IFFK")
    if not syn and mb.get("short_synopsis"):
        syn, syn_src = mb["short_synopsis"], "MUBI"
    if not syn and jc.get("shortDescription"):
        syn, syn_src = jc["shortDescription"], "JustWatch"
    if not syn:
        syn_src = None

    runtime = lb.get("runtime") or mb.get("duration") or jc.get("runtime")
    if not runtime and re.match(r"\s*\d{2,3}", f.get("durationText") or ""):  # handbook / IFFK listing, e.g. "115 min"
        runtime = int(re.match(r"\s*(\d{2,3})", f["durationText"]).group(1))
    if RUNTIMES.get(f["id"], {}).get("runtime"):  # a hand-checked running time wins
        runtime = int(RUNTIMES[f["id"]]["runtime"])
    genres = []
    for g in (fx.get("genres") or []) + (lb.get("genres2") or []) + (lb.get("genres") or []) + (mb.get("genres") or []) + [g.get("translation") for g in jc.get("genres") or []] + (wd.get("genres") or []):
        g2 = fix_genre(g.replace("-", " ") if g else "") if g else None
        if g2 and g2 not in genres:
            genres.append(g2)
    if "Animation" not in genres and "Kinetic Reveries" in f["primaryCategory"]:
        genres.append("Animation")
    if "Horror" not in genres and "Horror Flicks" in f["primaryCategory"]:
        genres.append("Horror")
    if year and year < 1930 and "Silent" not in genres:
        genres.append("Silent")

    # images
    poster = f["poster"] if f.get("poster") and "film_default" not in f["poster"] else None
    poster_src = "IFFK" if poster else None
    square_iffk = poster if poster and not is_portrait(poster) else None
    if square_iffk:  # iffk.in now uploads many posters as padded squares; prefer a real portrait poster from elsewhere
        poster, poster_src = None, None
    if not poster and lb.get("poster"):
        poster, poster_src = lb["poster"], "Letterboxd"
    if not poster and im.get("i", {}).get("imageUrl"):
        poster, poster_src = imdb_img(im["i"]["imageUrl"]), "IMDb"
    if not poster and jc.get("posterUrl"):
        poster, poster_src = jw_img(jc["posterUrl"]), "JustWatch"
    stills = list(f.get("stills") or [])
    backdrop = (mb.get("stills") or {}).get("retina") or (jw_img(jc["backdrops"][0]["backdropUrl"], "s1440") if jc.get("backdrops") else None) or (stills[0] if stills else None)
    if not poster and square_iffk:
        poster, poster_src = square_iffk, "IFFK"
    if not poster and mb.get("stills"):
        poster, poster_src = mb["stills"].get("standard"), "MUBI"
    if jc.get("backdrops"):
        stills += [jw_img(b["backdropUrl"], "s1440") for b in jc["backdrops"][:4]]
    stills = list(dict.fromkeys(stills))[:10]

    # trailer (prefer YouTube embeds)
    trailer = None
    yt_clip = next((c for c in jc.get("clips") or [] if c.get("provider") == "YOUTUBE"), None)
    if lb.get("trailer"):
        trailer = {"kind": "youtube", "id": lb["trailer"], "source": "Letterboxd"}
    elif yt_clip:
        trailer = {"kind": "youtube", "id": yt_clip["externalId"], "source": "JustWatch"}
    elif mb.get("optimised_trailers") or mb.get("trailer_url"):
        opts = {t["profile"]: t["url"] for t in mb.get("optimised_trailers") or []}
        trailer = {"kind": "mp4", "url": opts.get("720p") or opts.get("480p") or mb.get("trailer_url"), "source": "MUBI"}
    elif e.get("youtube"):
        trailer = {"kind": "youtube", "id": e["youtube"]["id"], "source": "YouTube search", "note": e["youtube"]["title"],
                   "channel": e["youtube"].get("channel"), "evidence": [x.split(":")[0] for x in e["youtube"].get("evidence", [])]}

    # ratings & reviews
    ratings = {}
    if ir:
        ratings["imdb"] = {"value": ir["rating"], "outOf": 10, "count": ir["votes"]}
    elif jc.get("scoring", {}).get("imdbScore"):
        ratings["imdb"] = {"value": jc["scoring"]["imdbScore"], "outOf": 10, "count": jc["scoring"].get("imdbVotes")}
    if lb.get("rating"):
        ratings["letterboxd"] = {"value": round(lb["rating"], 2), "outOf": 5, "count": lb.get("ratingCount")}
    if mb.get("average_rating"):
        ratings["mubi"] = {"value": mb["average_rating"], "outOf": 5, "count": mb.get("number_of_ratings")}
    if mb.get("critic_review_rating"):
        ratings["mubiCritics"] = {"value": round(mb["critic_review_rating"], 1), "outOf": 5, "count": len(e.get("mubiCritics") or [])}
    sc = jc.get("scoring") or {}
    if sc.get("tomatoMeter"):
        ratings["rottenTomatoes"] = {"value": sc["tomatoMeter"], "outOf": 100, "certifiedFresh": bool(sc.get("certifiedFresh"))}
    if sc.get("tmdbScore"):
        ratings["tmdb"] = {"value": round(sc["tmdbScore"], 1), "outOf": 10}
    # combined 0-10 score for sorting
    parts = []
    if "imdb" in ratings and (ratings["imdb"].get("count") or 0) >= 50: parts.append(ratings["imdb"]["value"])
    if "letterboxd" in ratings and (ratings["letterboxd"].get("count") or 0) >= 30: parts.append(ratings["letterboxd"]["value"] * 2)
    if "mubi" in ratings and (ratings["mubi"].get("count") or 0) >= 30: parts.append(ratings["mubi"]["value"] * 2)
    buzz = round(sum(parts) / len(parts), 1) if parts else None

    reviews = [r for r in e.get("mubiCritics") or [] if r.get("url")][:12]

    # festivals & awards
    fests = []
    # hand-checked festival entries borrow the festival's name and logo from any film already matched to it
    extra_ev = []
    for z in fx.get("festivals") or []:
        ev = EVENTS.get(z["slug"])
        if ev and not any(x["industry_event"]["slug"] == z["slug"] and x.get("year") == z.get("year") and x["status"] == z["status"] for x in e.get("mubiEvents") or []):
            extra_ev.append({"year": z.get("year"), "status": z["status"], "display_text": z.get("award"), "industry_event": ev})
    for x in (e.get("mubiEvents") or []) + extra_ev:
        ev = x["industry_event"]
        fests.append({"event": ev["name"], "slug": ev["slug"], "type": ev.get("type"), "year": x.get("year"), "logo": ev.get("white_logo_url"),
                      "status": x["status"], "award": x.get("display_text") if x["status"] != "screening" else None})
    order = {"won": 0, "second_place": 1, "third_place": 1, "special_mention": 2, "honorable_mention": 2, "nominated": 3, "screening": 4}
    fests.sort(key=lambda z: (order.get(z["status"], 5), z["year"] or 9999))
    wins = [z for z in fests if z["status"] in ("won", "second_place", "third_place")]
    wd_awards = wd.get("awards") or []
    if not wins and wd_awards:
        wins = [{"event": a, "status": "won", "award": a} for a in wd_awards]
    BIG = {"cannes": "Cannes", "berlinale": "Berlin", "venice": "Venice", "toronto": "TIFF", "sundance": "Sundance", "locarno": "Locarno",
           "busan": "Busan", "rotterdam": "Rotterdam", "san-sebastian": "San Sebastián", "karlovy-vary": "Karlovy Vary", "oscars": "Oscars",
           "berlin": "Berlin", "tiff": "TIFF", "iffr": "Rotterdam", "nyff": "New York", "bfi-london": "London", "goya": "Goya", "goyas": "Goya", "cesar": "César", "cesars": "César"}
    circuits = []
    for z in fests:
        for k, v in BIG.items():
            if z["slug"] == k or z["slug"].startswith(k) or v.lower() in z["event"].lower():
                if v not in circuits:
                    circuits.append(v)
                CIRCUIT_SLUG.setdefault(v, z["slug"])

    # parental guidance
    india_cert = jc.get("ageCertification")
    mrc = (mb.get("content_rating") or {}).get("rating_code")
    warnings = [w["name"] for w in mb.get("content_warnings") or []]
    pg, pg_src = pg_level(india_cert, mrc, wd.get("mpa"), warnings)

    # OTT
    def offers(lst):
        o, seen_p = [], set()
        for x in lst or []:
            p = x["package"]["clearName"]
            key = (p, x["monetizationType"])
            if key in seen_p:
                continue
            seen_p.add(key)
            o.append({"provider": p, "type": {"FLATRATE": "Subscription", "ADS": "Free with ads", "FREE": "Free", "RENT": "Rent", "BUY": "Buy"}.get(x["monetizationType"], x["monetizationType"].title()),
                      "url": x.get("standardWebURL"), "icon": jw_img(x["package"].get("icon"), "s100") if x["package"].get("icon") else None})
        return o
    ott = {"IN": offers(jw.get("offersIN")), "US": offers(jw.get("offersUS")), "GB": offers(jw.get("offersGB"))}

    # links
    q = urllib.parse.quote_plus
    qtitle = f"{title} {year or ''}".strip()
    links = {
        "iffk": f["url"],
        "imdb": f"https://www.imdb.com/title/{imdb_id}/" if imdb_id else None,
        "imdbParentsGuide": f"https://www.imdb.com/title/{imdb_id}/parentalguide/" if imdb_id else None,
        "imdbAwards": f"https://www.imdb.com/title/{imdb_id}/awards/" if imdb_id else None,
        "imdbReviews": f"https://www.imdb.com/title/{imdb_id}/reviews/" if imdb_id else None,
        "letterboxd": lb.get("url"),
        "letterboxdReviews": (lb["url"] + "reviews/by/activity/") if lb.get("url") else None,
        "mubi": mb.get("web_url"),
        "mubiAwards": (mb["web_url"] + "/awards") if mb.get("web_url") else None,
        "wikipedia": wd.get("wikipedia") or fx.get("wikipedia"),
        "wikidata": wd.get("wikidata"),
        "rottenTomatoes": f"https://www.rottentomatoes.com/{wd['rt']}" if wd.get("rt") else None,
        "metacritic": f"https://www.metacritic.com/{wd['mc']}" if wd.get("mc") else None,
        "tmdb": f"https://www.themoviedb.org/movie/{lb.get('tmdbId') or wd.get('tmdb')}" if (lb.get("tmdbId") or wd.get("tmdb")) else None,
        "justwatch": ("https://www.justwatch.com" + jc["fullPath"]) if jc.get("fullPath") else f"https://www.justwatch.com/in/search?q={q(title)}",
        "youtubeTrailerSearch": f"https://www.youtube.com/results?search_query={q(qtitle + ' trailer')}",
        "reviewSearch": f"https://www.google.com/search?q={q(chr(34) + title + chr(34) + ' ' + str(year or '') + ' film review')}",
        "letterboxdSearch": None if lb.get("url") else f"https://letterboxd.com/search/films/{q(title)}/",
    }
    links = {k: v for k, v in links.items() if v}

    cats = [cat_by_id[c]["name"] for c in f["categories"]]
    section = f["primaryCategory"] or cats[0]
    sec_short = re.sub(r"\s*:\s*", ": ", section).replace("Centernary", "Centenary")
    # A film's slug is the key for everyone's saved picks, so once assigned it never changes,
    # even if IFFK later edits the title. New films get a fresh slug that no other film has used.
    slug = REGISTRY.get(f["id"])
    if not slug:
        base = slugify(title)
        slug, n = base, 1
        while slug in set(REGISTRY.values()):
            n += 1
            slug = f"{base}-{n}"
        REGISTRY[f["id"]] = slug

    country_regions = list(dict.fromkeys(region(c) for c in countries))
    out.append({
        "slug": slug, "iffkId": f["id"], "title": title, "originalTitle": orig if norm(orig) != norm(title) else None,
        "year": year, "section": sec_short, "sectionGroup": section_group(section),
        "countries": countries, "regions": country_regions, "continents": list(dict.fromkeys(continent(c) for c in countries)),
        "languages": languages, "directors": directors, "cast": cast, "crew": crew, "producers": producers, "writers": writers,
        "synopsis": syn, "synopsisSource": syn_src, "runtime": runtime, "runtimeBucket": bucket_runtime(runtime),
        "genres": genres, "themes": lb.get("themes") or [],
        "studios": [c for c in dict.fromkeys(lb.get("companies") or []) if c][:6],
        "decade": f"{year // 10 * 10}s" if year else None,
        "era": "New (2025–26)" if year and year >= 2025 else ("Recent (2015–24)" if year and year >= 2015 else ("Modern (1990–2014)" if year and year >= 1990 else ("Classic (before 1990)" if year else "Unknown"))),
        "poster": poster, "posterSource": poster_src, "backdrop": backdrop, "stills": stills, "trailer": trailer,
        "ratings": ratings, "score": buzz, "reviews": reviews,
        "festivals": fests[:40], "festivalCount": len({(z['event'], z['year']) for z in fests}), "wins": wins[:20],
        "nominations": (wd.get("nominations") or [])[:15], "circuits": circuits,
        "certification": {"guidance": pg, "source": pg_src, "india": india_cert, "mpa": (wd.get("mpa") or [None])[0],
                          "mubi": (mb.get("content_rating") or {}).get("label"), "warnings": warnings},
        "ott": ott, "streamingInIndia": bool(ott["IN"]), "links": links,
        "matched": {k: bool(v) for k, v in {"imdb": imdb_id, "letterboxd": lb, "mubi": mb, "justwatch": jw}.items()},
    })

out.sort(key=lambda x: (x["sectionGroup"] != "Competition", x["section"], x["title"]))
meta = {"festival": "International Film Festival of Kerala", "edition": "IFFK 2026", "generatedAt": datetime.datetime.now(datetime.UTC).isoformat(),
        "sections": [{"name": re.sub(r"\s*:\s*", ": ", c["name"]).replace("Centernary", "Centenary"), "count": c.get("scraped") or 0,
                      "group": section_group(c["name"])} for c in raw["categories"]],
        "scheduleAvailable": False, "circuitSlugs": CIRCUIT_SLUG}
json.dump({"meta": meta, "films": out}, open(OUT, "w"), ensure_ascii=False)
json.dump(REGISTRY, open(REG_PATH, "w"), ensure_ascii=False, indent=0, sort_keys=True)
print(len(out), "films ->", OUT, os.path.getsize(OUT) // 1024, "KB")
for k in ["poster", "trailer", "runtime", "synopsis", "score"]:
    print(k, sum(1 for x in out if x.get(k)))
print("genres", sum(1 for x in out if x["genres"]), "wins", sum(1 for x in out if x["wins"]), "festivals", sum(1 for x in out if x["festivals"]),
      "ott IN", sum(1 for x in out if x["streamingInIndia"]), "reviews", sum(1 for x in out if x["reviews"]), "pg rated", sum(1 for x in out if x["certification"]["guidance"] != "Not rated"))
print(Counter(x["sectionGroup"] for x in out))
print(Counter(r for x in out for r in x["regions"]).most_common())
print(Counter(g for x in out for g in x["genres"]).most_common())
