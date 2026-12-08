"""Download logos into public/logos so they work offline.

- site icons (IMDb, Letterboxd, MUBI, critics' publications, streaming services…) -> public/logos/site/<domain>.png
- festival logos (white, from MUBI)                                               -> public/logos/fest/<slug>.png
Writes data/logos.json listing what is available.
"""
import json, os, io, sys, hashlib, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

APP = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FILMS = json.load(open(os.path.join(APP, "data", "films.json")))["films"]
SITE_DIR = os.path.join(APP, "public", "logos", "site")
FEST_DIR = os.path.join(APP, "public", "logos", "fest")
os.makedirs(SITE_DIR, exist_ok=True)
os.makedirs(FEST_DIR, exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0 (IFFK planner logo fetch)"}

BRANDS = ["imdb.com", "letterboxd.com", "mubi.com", "rottentomatoes.com", "metacritic.com", "themoviedb.org", "wikipedia.org",
          "wikidata.org", "justwatch.com", "youtube.com", "google.com", "iffk.in"]


def dom(url):
    h = (urllib.parse.urlparse(url).hostname or "").lower()
    for p in ("www.", "m.", "en."):
        if h.startswith(p):
            h = h[len(p):]
    return h


def get(url):
    try:
        return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read()
    except Exception as e:
        print("fail", url, e, file=sys.stderr)
        return None


def favicon(d):
    return get("https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url="
               + urllib.parse.quote(f"https://{d}", safe="") + "&size=128")


DEFAULT = {hashlib.md5(b).hexdigest() for b in [favicon("no-such-site-x9q7.example"), favicon("another-missing-zz81.invalid")] if b}

domains = set(BRANDS)
for f in FILMS:
    for r in f["reviews"]:
        domains.add(dom(r["url"]))
    for region in f["ott"].values():
        for o in region:
            if o.get("url"):
                domains.add(dom(o["url"]))
domains.discard("")


def save_site(d):
    out = os.path.join(SITE_DIR, d + ".webp")
    if os.path.exists(out):
        return d
    b = favicon(d)
    if not b or hashlib.md5(b).hexdigest() in DEFAULT:
        return None
    try:
        im = Image.open(io.BytesIO(b)).convert("RGBA")
        if im.width < 32:  # too small to look good
            return None
        im.resize((128, 128), Image.LANCZOS).save(out, "WEBP", quality=90, method=6)
        return d
    except Exception:
        return None


fests = {}
for f in FILMS:
    for z in f["festivals"]:
        if z.get("logo") and z.get("slug"):
            fests.setdefault(z["slug"], z["logo"])


def save_fest(item):
    slug, url = item
    out = os.path.join(FEST_DIR, slug + ".webp")
    if not os.path.exists(out):
        b = get(url)
        if not b:
            return None
        try:
            im = Image.open(io.BytesIO(b)).convert("RGBA")
            box = im.getbbox()  # trim transparent margins
            if not box:
                return None
            im = im.crop(box)
            h = 108
            im = im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)
            im.save(out, "WEBP", quality=90, method=6)
        except Exception:
            return None
    w, h = Image.open(out).size
    return slug, round(w / h, 2)


with ThreadPoolExecutor(10) as ex:
    sites = sorted(x for x in ex.map(save_site, sorted(domains)) if x)
    fest_ok = dict(x for x in ex.map(save_fest, sorted(fests.items())) if x)

json.dump({"sites": sites, "fests": fest_ok}, open(os.path.join(APP, "data", "logos.json"), "w"))
print(f"site logos {len(sites)}/{len(domains)}, festival logos {len(fest_ok)}/{len(fests)}")
