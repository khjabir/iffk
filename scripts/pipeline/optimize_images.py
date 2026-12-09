"""Download every poster, backdrop, still and director photo once and re-encode it as a small WebP
sized for phone screens, so the app never makes people download 800 KB festival originals.

Rewrites data/films.json in place:
  poster -> /img/p/<id>.webp (240 px wide)        posterColor -> dominant colour for the placeholder
  backdrop -> /img/b/<id>.webp (828 px wide)      backdropColor
  stills -> /img/s/<id>.webp (300 px tall)
  directors[].photo -> /img/d/<id>.webp (160 px square)
Originals are kept in *Original fields. Images that fail to download keep their remote URL.
"""
import json, os, io, hashlib, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps, ImageStat, ImageChops

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.abspath(os.path.join(HERE, "..", ".."))
DATA = os.path.join(APP, "data", "films.json")
PUB = os.path.join(APP, "public", "img")
CACHE = os.path.join(HERE, "raw", "img")
os.makedirs(CACHE, exist_ok=True)
# folder names must differ by more than letter case: macOS treats "p" and "P" as the same folder
DIRNAME = {"p": "p-sm", "P": "p-lg", "b": "b-sm", "B": "b-lg", "s": "s-sm", "S": "s-lg", "d": "d"}
for d in DIRNAME.values():
    os.makedirs(os.path.join(PUB, d), exist_ok=True)

# Two sizes per image so 2x and 3x phone screens each get a sharp file without over-downloading.
# kind: (resize mode, size, quality)
SPEC = {
    "p": ("w", 240, 86),    # poster tiles and rows (118 px / 64 px wide) on 1x-2x screens
    "P": ("w", 480, 84),    # posters on 3x screens and the film page poster
    "b": ("w", 828, 74),    # film page backdrop, 2x phones
    "B": ("w", 1440, 78),   # backdrop on 3x phones and the desktop frame
    "s": ("h", 300, 82),    # stills strip (150 px tall) on 2x
    "S": ("h", 450, 80),    # stills on 3x
    "d": ("sq", 240, 82),   # director photo (72 px circle, sharp up to 3x)
}


def key(url):
    return hashlib.sha1(url.encode()).hexdigest()[:16]


def fetch(url):
    p = os.path.join(CACHE, key(url))
    if os.path.exists(p):
        return open(p, "rb").read()
    for _ in range(3):
        try:
            b = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read()
            open(p, "wb").write(b)
            return b
        except Exception as e:
            err = e
    print("fail", url[:90], err, file=sys.stderr)
    return None


def dominant(im):
    r, g, b = [int(x) for x in ImageStat.Stat(im.convert("RGB").resize((24, 24))).mean]
    # darken a little so light text stays readable over the placeholder
    return "#%02x%02x%02x" % (int(r * 0.8), int(g * 0.8), int(b * 0.8))


def make(job):
    url, kind = job
    if not url or url.startswith("/"):
        return job, None
    out_rel = f"/img/{DIRNAME[kind]}/{key(url)}.webp"
    out = os.path.join(APP, "public", out_rel.lstrip("/"))
    meta = os.path.join(CACHE, f"{'v3' if kind in 'pP' else 'v2'}-{DIRNAME[kind]}-{key(url)}.json")
    if os.path.exists(out) and os.path.exists(meta):
        return job, json.load(open(meta))
    b = fetch(url)
    if not b:
        return job, None
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(b)))
        im = im.convert("RGB")
        mode, size, q = SPEC[kind]
        if kind in "pP":
            # IFFK pads many uploads onto a square of black or flat colour: trim the padding first
            bg = Image.new("RGB", im.size, im.getpixel((0, 0)))
            box = ImageChops.difference(im, bg).convert("L").point(lambda v: 255 if v > 28 else 0).getbbox()
            if box and (box[2] - box[0]) * (box[3] - box[1]) < 0.9 * im.width * im.height and (box[2] - box[0]) > 80 and (box[3] - box[1]) > 80:
                im = im.crop(box)
        if mode == "w" and im.width > size:
            im = im.resize((size, round(im.height * size / im.width)), Image.LANCZOS)
        elif mode == "h" and im.height > size:
            im = im.resize((round(im.width * size / im.height), size), Image.LANCZOS)
        elif mode == "sq":
            im = ImageOps.fit(im, (size, size), Image.LANCZOS, centering=(0.5, 0.35))
        if kind in "pP" and im.height / im.width < 1.2:
            # IFFK sometimes uploads a landscape still as the "poster": crop a centred 2:3 portrait
            th = im.height
            tw = round(th * 2 / 3)
            left = (im.width - tw) // 2
            im = im.crop((left, 0, left + tw, th))
            if im.width > size:
                im = im.resize((size, round(im.height * size / im.width)), Image.LANCZOS)
        im.save(out, "WEBP", quality=q, method=6, sharp_yuv=True)
        info = {"src": out_rel, "w": im.width, "h": im.height, "c": dominant(im)}
        json.dump(info, open(meta, "w"))
        return job, info
    except Exception as e:
        print("bad image", url[:90], e, file=sys.stderr)
        return job, None


data = json.load(open(DATA))
films = data["films"]
jobs = set()
for f in films:
    f.setdefault("posterOriginal", f.get("poster"))
    f.setdefault("backdropOriginal", f.get("backdrop"))
    f.setdefault("stillsOriginal", f.get("stills"))
    for k in "pP":
        jobs.add((f["posterOriginal"], k))
    for k in "bB":
        jobs.add((f["backdropOriginal"], k))
    for s in f["stillsOriginal"] or []:
        jobs.add((s, "s"))
        jobs.add((s, "S"))
    for d in f["directors"]:
        d.setdefault("photoOriginal", d.get("photo"))
        jobs.add((d["photoOriginal"], "d"))
jobs = [j for j in jobs if j[0]]

with ThreadPoolExecutor(8) as ex:
    done = dict(ex.map(make, jobs))

ok = 0
for f in films:
    p, P = done.get((f["posterOriginal"], "p")), done.get((f["posterOriginal"], "P"))
    f["poster"] = p["src"] if p else f["posterOriginal"]
    f["posterLarge"] = P["src"] if P and p and P["w"] > p["w"] else None  # only when the source was big enough
    f["posterColor"] = p["c"] if p else None
    b, B = done.get((f["backdropOriginal"], "b")), done.get((f["backdropOriginal"], "B"))
    f["backdrop"] = b["src"] if b else f["backdropOriginal"]
    f["backdropLarge"] = B["src"] if B and b and B["w"] > b["w"] else None
    f["backdropColor"] = b["c"] if b else None
    f["stills"] = [(done.get((s, "s")) or {}).get("src") or s for s in f["stillsOriginal"] or []]
    f["stillsLarge"] = [((done.get((s, "S")) or {}).get("src") if (done.get((s, "S")) or {}).get("h", 0) > (done.get((s, "s")) or {}).get("h", 0) else None) for s in f["stillsOriginal"] or []]
    for d in f["directors"]:
        dp = done.get((d["photoOriginal"], "d"))
        d["photo"] = dp["src"] if dp else d["photoOriginal"]
    ok += bool(p)

json.dump(data, open(DATA, "w"), ensure_ascii=False)
size = sum(os.path.getsize(os.path.join(dp, fn)) for dp, _, fns in os.walk(PUB) for fn in fns if fn.endswith(".webp"))
print(f"optimised {sum(1 for v in done.values() if v)}/{len(jobs)} images, posters local for {ok}/{len(films)} films, {size // 1024} KB total")
