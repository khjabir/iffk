"""Scrape the IFFK 2026 programme from iffk.in into iffk_raw.json."""
import json, re, html, time, sys, os
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = "https://iffk.in"
UA = {"User-Agent": "Mozilla/5.0 (iffk-planner scraper)"}
CACHE = os.path.join(os.path.dirname(__file__), "raw", "cache")
os.makedirs(CACHE, exist_ok=True)


def get(url, cache=True):
    key = re.sub(r"[^A-Za-z0-9]+", "_", url)[-180:]
    p = os.path.join(CACHE, key)
    if cache and os.path.exists(p):
        return open(p, encoding="utf-8").read()
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers=UA)
            s = urllib.request.urlopen(req, timeout=40).read().decode("utf-8", "replace")
            open(p, "w", encoding="utf-8").write(s)
            return s
        except Exception as e:
            print("retry", url, e, file=sys.stderr)
            time.sleep(2 + attempt * 2)
    return None


def clean(s):
    s = re.sub(r"<br\s*/?>", "\n", s or "")
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s).replace("\xa0", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = "\n".join(l.strip() for l in s.split("\n"))
    return s.strip()


def nil(s):
    s = clean(s)
    return None if not s or s.lower() in ("will be updated", "nil", "na", "-", "n/a") else s


# ---------- categories ----------
home = get(BASE + "/filmdetail/MjEwMTMwMC45Ng==")
cats = {}
for cid, name, cnt in re.findall(r'filmdetailbycategory/([^"]+)">([^<]+?)\s*<span>\s*\((\d+)\)', home):
    cats[cid] = {"id": cid, "name": clean(name), "count": int(cnt)}
for cid, name in re.findall(r'filmcategorylist/([^"]+)" class="nav-link[^"]*" aria-label="([^"]+)"', home):
    cats.setdefault(cid, {"id": cid, "name": clean(name), "count": None})
print(len(cats), "categories", file=sys.stderr)

CARD = re.compile(
    r'<div class="team-card">.*?filmdetail/([^"]+)".*?<img src="([^"]+)".*?<h3>(.*?)</h3>.*?<h5>.*?>(.*?)</a>.*?<h6>(.*?)</h6>\s*<h6>(.*?)</h6>',
    re.S,
)


def scrape_category(c):
    films, page = [], 1
    while page < 40:
        url = f"{BASE}/filmcategorylist/{c['id']}" + (f"?page={page}" if page > 1 else "")
        s = get(url)
        if s is None and page == 1:
            s = get(f"{BASE}/filmdetailbycategory/{c['id']}") or ""
        s = s or ""
        found = CARD.findall(s)
        if page > 1 and not found:
            break
        new = 0
        for fid, poster, orig, title, year, lang in found:
            if fid not in [f["id"] for f in films]:
                films.append({"id": fid, "poster": poster, "originalTitle": clean(orig),
                              "title": clean(title), "year": clean(year), "language": clean(lang)})
                new += 1
        if not new:
            break
        if 'id="load-more"' not in s and page == 1:
            break
        page += 1
    return c["id"], films


with ThreadPoolExecutor(8) as ex:
    results = dict(ex.map(scrape_category, cats.values()))

films = {}
for cid, lst in results.items():
    cats[cid]["scraped"] = len(lst)
    for f in lst:
        d = films.setdefault(f["id"], {**f, "categories": []})
        if cid not in d["categories"]:
            d["categories"].append(cid)
for c in cats.values():
    print(f"{c['scraped']:4} / {c['count']}  {c['name']}", file=sys.stderr)
print(len(films), "unique films", file=sys.stderr)


# ---------- detail ----------
def card(s, title):
    m = re.search(r'<h5 class="card-title">.*?' + title + r'.*?</h5>\s*<p class="card-text">(.*?)</p>', s, re.S)
    return nil(m.group(1)) if m else None


def scrape_detail(fid):
    s = get(f"{BASE}/filmdetail/{fid}") or ""
    s_live = re.sub(r"<!--.*?-->", "", s, flags=re.S)
    d = {"id": fid, "url": f"{BASE}/filmdetail/{fid}"}
    m = re.search(r'pg-blog-item-category"><i[^>]*></i>(.*?)</h6>', s_live, re.S)
    d["primaryCategory"] = clean(m.group(1)) if m else None
    m = re.search(r'pg-blog-item-title[^>]*>\s*<strong>(.*?)</strong>', s_live, re.S)
    d["heading"] = clean(m.group(1)) if m else None
    m = re.search(r'bi-calendar-check"></i>(.*?)</span>', s_live, re.S)
    d["year"] = clean(m.group(1)) if m else None
    m = re.search(r'bi-translate"></i>(.*?)</span>', s_live, re.S)
    d["language"] = clean(m.group(1)) if m else None
    m = re.search(r'bi-geo-alt-fill"></i>(.*?)</span>', s_live, re.S)
    d["country"] = clean(m.group(1)) if m else None
    # directors (can be several)
    dirs = []
    for blk in re.findall(r'<div class="director-section">(.*?)</div>\s*</div>', s_live, re.S):
        img = re.search(r'<img src="([^"]+)"', blk)
        name = re.search(r"<h4><strong>(.*?)</strong></h4>", blk, re.S)
        bio = re.search(r"</h4>\s*(.*)$", blk, re.S)
        if name:
            dirs.append({"name": clean(name.group(1)), "photo": img.group(1) if img else None,
                         "bio": nil(bio.group(1)) if bio else None})
    if not dirs:
        for img, name in re.findall(r'<figure class="director-photo[^>]*>\s*<img src="([^"]+)" alt="([^"]*)"', s_live):
            dirs.append({"name": clean(name), "photo": img, "bio": None})
    d["directors"] = dirs
    m = re.search(r"<h5> Synopsis </h5>\s*(.*?)</div>", s_live, re.S)
    d["synopsis"] = nil(m.group(1)) if m else None
    d["cast"] = card(s_live, "Details of Cast")
    d["crew"] = card(s_live, "Details of Crew")
    d["producer"] = card(s_live, "Producer Details")
    d["writer"] = card(s_live, "Writer Details")
    st = re.search(r"bi-camera-fill\"></i> Stills</h2>(.*?)(?:<footer|related|Recent)", s_live, re.S)
    d["stills"] = re.findall(r'data-fancybox="gallery" href="([^"]+)"', st.group(1) if st else s_live)
    yt = re.findall(r'(?:youtube\.com/(?:embed/|watch\?v=)|youtu\.be/)([A-Za-z0-9_-]{11})', s_live)
    d["iffkTrailer"] = yt[0] if yt else None
    m = re.search(r'bi-clock[^"]*"></i>(.*?)</span>', s_live, re.S)
    d["durationText"] = clean(m.group(1)) if m else None
    return d


with ThreadPoolExecutor(8) as ex:
    details = list(ex.map(scrape_detail, films.keys()))
for d in details:
    f = films[d["id"]]
    for k, v in d.items():
        if v not in (None, [], "") or k not in f:
            f[k] = v

# Films announced earlier but missing from iffk.in now (the site drops pages during maintenance) are kept,
# marked with the date they went missing. Remove one by hand from iffk_raw.json once it is really out of the programme.
prev_path = os.path.join(os.path.dirname(__file__), "iffk_raw.json")
if os.path.exists(prev_path):
    prev = json.load(open(prev_path, encoding="utf-8"))
    for c in prev.get("categories", []):
        if c["id"] not in cats and any(c["id"] in f.get("categories", []) for f in prev["films"] if f["id"] not in films):
            cats[c["id"]] = {**c, "scraped": 0, "missingFromSite": True}
    seen_titles = {(f.get("title") or "").lower() for f in films.values()}
    for f in prev["films"]:
        if f["id"] not in films and (f.get("title") or "").lower() not in seen_titles:
            if f.get("source") == "handbook":  # added from the festival handbook; dropped automatically once iffk.in lists the same title
                films[f["id"]] = f
                continue
            films[f["id"]] = {**f, "missingSince": f.get("missingSince") or time.strftime("%Y-%m-%d")}
            print("kept (missing from site):", f.get("title"), file=sys.stderr)

json.dump({"categories": list(cats.values()), "films": list(films.values())},
          open(os.path.join(os.path.dirname(__file__), "iffk_raw.json"), "w"), ensure_ascii=False, indent=1)
print("done", file=sys.stderr)
