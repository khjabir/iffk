#!/usr/bin/env python3
"""
Director profiles from Wikidata (CC0), for the film pages: a short bio written from facts (birth year and place,
first feature, major awards), the films they directed, and their IMDb and Wikipedia links. Writes data/directors.json.
Uses the regular Wikidata API (not the query service) and waits whenever Wikidata asks clients to slow down.
Resumable: lookups are cached in out/dir/, so it can be stopped and run again. Run each step in order:

  python3 scripts/directors.py films     # match festival films by IMDb id -> their directors
  python3 scripts/directors.py names     # directors still unmatched: look up people by name who work in film
  python3 scripts/directors.py people    # facts for every matched director
  python3 scripts/directors.py works     # each director's films (works with "director" = them)
  python3 scripts/directors.py labels    # names of places, countries, awards and film types used above
  python3 scripts/directors.py build     # write data/directors.json (short bios generated from the facts)
"""
import json, os, re, sys, time, unicodedata, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERE = os.path.join(ROOT, "out", "dir")  # lookup cache (gitignored)
os.makedirs(HERE, exist_ok=True)
UA = "IFFK-planner/1.0 (open-source film festival planner; https://31iffk.vercel.app)"  # Wikimedia asks for a descriptive User-Agent
API = "https://www.wikidata.org/w/api.php"
def _jobs():
    films = json.load(open(os.path.join(ROOT, "data", "films.json")))["films"]
    out = []
    for f in films:
        t = re.search(r"tt\d+", (f.get("links") or {}).get("imdb") or "")
        out.append({"slug": f["slug"], "title": f["title"], "year": f.get("year"), "tt": t.group(0) if t else None,
                    "directors": [{"name": d["name"]} for d in f.get("directors", [])]})
    return out


jobs = _jobs()
deadline = time.time() + float(os.environ.get("BUDGET", "160"))


def load(name, default):
    p = os.path.join(HERE, name)
    return json.load(open(p)) if os.path.exists(p) else default


def save(name, data):
    p = os.path.join(HERE, name)
    json.dump(data, open(p + ".tmp", "w"), ensure_ascii=False)
    os.replace(p + ".tmp", p)


def api(**params):
    params.update(format="json", maxlag="5")
    url = API + "?" + urllib.parse.urlencode(params)
    fails = 0
    while fails < 5:
        if time.time() > deadline: raise SystemExit("time budget used while Wikidata asked us to wait; run again")
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                d = json.load(r)
            if "error" in d and d["error"].get("code") == "maxlag":
                # Wikidata is busy and asked clients to back off: wait as asked, then try again
                time.sleep(max(5, float(d["error"].get("lag", 5)))); continue
            time.sleep(0.3)
            return d
        except Exception as e:
            fails += 1
            print("  retry", fails, type(e).__name__, str(e)[:100], flush=True)
            time.sleep(4 * fails)
    raise SystemExit("Wikidata API did not answer; run again later")


ENT = load("entities.json", {})  # qid -> trimmed entity


def trim(e):
    claims = {}
    for pid in ("P31", "P57", "P345", "P569", "P570", "P19", "P27", "P21", "P106", "P166", "P577", "P17", "P1476"):
        out = []
        for c in e.get("claims", {}).get(pid, []):
            dv = c.get("mainsnak", {}).get("datavalue", {}).get("value")
            if dv is None or c.get("rank") == "deprecated": continue
            if isinstance(dv, dict) and "id" in dv: val = dv["id"]
            elif isinstance(dv, dict) and "time" in dv: val = dv["time"]
            elif isinstance(dv, dict) and "text" in dv: val = dv["text"]
            else: val = dv
            q = {}
            for qp in ("P585", "P1686"):
                for s in c.get("qualifiers", {}).get(qp, []):
                    qv = s.get("datavalue", {}).get("value")
                    if isinstance(qv, dict): q[qp] = qv.get("id") or qv.get("time")
            out.append([val, q] if q else val)
        if out: claims[pid] = out
    lab = e.get("labels", {})
    return {"label": (lab.get("en") or lab.get("mul") or next(iter(lab.values()), {})).get("value"),
            "desc": e.get("descriptions", {}).get("en", {}).get("value"),
            "enwiki": e.get("sitelinks", {}).get("enwiki", {}).get("title"),
            "claims": claims}


def fetch(qids, full=True):
    need = [q for q in dict.fromkeys(qids) if q and q not in ENT]
    for i in range(0, len(need), 50):
        if time.time() > deadline: save("entities.json", ENT); raise SystemExit("time budget used; run again")
        d = api(action="wbgetentities", ids="|".join(need[i:i + 50]),
                props="labels|descriptions|claims|sitelinks" if full else "labels", languages="en|mul", sitefilter="enwiki")
        for q, e in d.get("entities", {}).items():
            ENT[q] = trim(e) if "missing" not in e else {"missing": True}
    save("entities.json", ENT)


def search(query, limit=50):
    d = api(action="query", list="search", srsearch=query, srlimit=str(limit), srnamespace="0")
    return [r["title"] for r in d.get("query", {}).get("search", [])]


def ids(e, pid):
    return [c[0] if isinstance(c, list) else c for c in (e or {}).get("claims", {}).get(pid, [])]


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]", "", s)


def step_films():
    out = load("films_wd.json", {})
    tts = [j["tt"] for j in jobs if j["tt"] and j["tt"] not in out]
    for i in range(0, len(tts), 10):
        if time.time() > deadline: break
        chunk = tts[i:i + 10]
        found = search("haswbstatement:" + "|".join("P345=" + t for t in chunk))
        fetch(found)
        for t in chunk: out[t] = None
        for q in found:
            for t in ids(ENT.get(q), "P345"):
                if t in out and t in chunk: out[t] = q
        save("films_wd.json", out)
        print("films", len(out), flush=True)


FILM_JOBS = {"Q2526255", "Q3455803", "Q28389", "Q1414443", "Q4220892", "Q3282637", "Q2259451", "Q1053574", "Q222344", "Q947873", "Q33999", "Q10800557", "Q3391743", "Q36180"}


def matched():
    fw = load("films_wd.json", {})
    m = {}
    for j in jobs:
        film = ENT.get(fw.get(j["tt"] or "") or "")
        dirs = ids(film, "P57")
        if not dirs: continue
        fetch(dirs)
        labelled = [(q, ENT.get(q, {}).get("label")) for q in dirs]
        for d in j["directors"]:
            hit = [q for q, l in labelled if norm(l) == norm(d["name"])]
            if not hit and len(dirs) == 1 and len(j["directors"]) == 1: hit = dirs
            if hit: m[d["name"]] = hit[0]
    return m


def step_names():
    m = matched()
    out = load("names_wd.json", {})
    todo = sorted({d["name"] for j in jobs for d in j["directors"]} - set(m) - set(out))
    print("unmatched names", len(todo), flush=True)
    for n in todo:
        if time.time() > deadline: break
        d = api(action="wbsearchentities", search=n, language="en", type="item", limit="10")
        cands = [r["id"] for r in d.get("search", []) if norm(r.get("label")) == norm(n) or any(norm(a) == norm(n) for a in r.get("aliases", []))]
        fetch(cands)
        best, score = None, 0
        for q in cands:
            e = ENT.get(q, {})
            if "Q5" not in ids(e, "P31"): continue
            s = 5 * bool(set(ids(e, "P106")) & FILM_JOBS) + 1
            if s > score: best, score = q, s
        out[n] = best if score >= 6 else None  # only people who work in film
        save("names_wd.json", out)
    print("names done", len(out), "matched", sum(1 for x in out.values() if x), flush=True)


def people():
    m = matched()
    m.update({k: q for k, q in load("names_wd.json", {}).items() if q})
    return m


def step_people():
    m = people()
    fetch(list(m.values()))
    print("people", len(set(m.values())), flush=True)


def step_works():
    m = people()
    out = load("works_wd.json", {})
    for q in sorted(set(m.values())):
        if q in out: continue
        if time.time() > deadline: break
        out[q] = search("haswbstatement:P57=" + q, 200)
        save("works_wd.json", out)
    allw = [w for ws in out.values() for w in ws]
    print("works lists", len(out), "/", len(set(m.values())), "films", len(set(allw)), flush=True)
    fetch(allw)
    print("works fetched", flush=True)


def step_labels():
    m = people()
    works = load("works_wd.json", {})
    need = set()
    for q in set(m.values()):
        e = ENT.get(q, {})
        for pid in ("P19", "P27", "P21", "P166", "P106"): need |= set(ids(e, pid))
        for c in e.get("claims", {}).get("P166", []):
            if isinstance(c, list) and c[1].get("P1686"): need.add(c[1]["P1686"])
        for w in works.get(q, []): need |= set(ids(ENT.get(w), "P31"))
    for p in list(need):
        if p in ENT: need |= set(ids(ENT[p], "P17"))
    fetch(sorted(need))
    places = [p for p in need if p in ENT]
    fetch(sorted({c for p in places for c in ids(ENT[p], "P17")}))
    print("labels", len(need), flush=True)


# ---------------------------------------------------------------- build data/directors.json
MAJOR = re.compile(r"Palme d|Golden Lion|Silver Lion|Golden Bear|Silver Bear|Grand Prix|Jury Prize|Cam[eé]ra d|Academy Award|BAFTA|C[eé]sar Award|Golden Globe|"
                   r"National Film Award|Kerala State Film Award|Golden Leopard|Tiger Award|Crystal Globe|Sundance|Orizzonti|Un Certain Regard|"
                   r"Suvarna Chakoram|Rajata Chakoram|Golden Crow Pheasant|FIPRESCI|European Film Award|Goya Award|Golden Shell|Golden Alexander|"
                   r"Padma (Shri|Bhushan|Vibhushan)|Dadasaheb Phalke|Silver Peacock|Golden Peacock|Venice|Berlin|Cannes", re.I)
FILMISH = re.compile(r"\bfilm\b|documentary|animated|feature", re.I)
NOT_FILM = re.compile(r"series|episode|season|music video|advertis|television program|video game|web series", re.I)


def year_of(t):
    m = re.match(r"[+-]?(\d{4})", t or "")
    return int(m.group(1)) if m else None


def label(q):
    return (ENT.get(q) or {}).get("label")


def bio_for(name, e, films):
    """A short factual bio, written from Wikidata facts (no text copied from anywhere)."""
    parts = []
    desc = (e.get("desc") or "").strip()
    if desc and not re.search(r"wikimedia|disambiguation", desc, re.I):
        desc = desc[0].upper() + desc[1:]
    else:
        desc = ""
    born = year_of(next(iter(ids(e, "P569")), None))
    died = year_of(next(iter(ids(e, "P570")), None))
    place = label(next(iter(ids(e, "P19")), None))
    bp = next(iter(ids(e, "P19")), None)
    pc = next(iter(ids(ENT.get(bp or ""), "P17")), None)
    country = label(pc)
    where = ", ".join(x for x in [place, country if country and country != place else None] if x)
    first = desc or "Filmmaker"
    life = (f"born {born}" if born else "") + (f" in {where}" if where else "")
    if not born and where: life = "born in " + where
    s = first + (f", {life}" if life else "") + (f" (died {died})" if died else "") + "."
    parts.append(s)
    feats = [f for f in films if not f.get("short")]
    dated = sorted([f for f in feats if f.get("year")], key=lambda f: f["year"])
    if dated:
        n = len(feats)
        parts.append(f"First feature: {dated[0]['title']} ({dated[0]['year']})." + (f" {n} features as director." if n >= 3 else ""))
    aw = []
    for c in e.get("claims", {}).get("P166", []):
        a, q = (c[0], c[1]) if isinstance(c, list) else (c, {})
        t = label(a)
        if not t or not MAJOR.search(t): continue
        y = year_of(q.get("P585")); f = label(q.get("P1686"))
        aw.append((y or 0, t + (f" for {f}" if f else "") + (f" ({y})" if y else "")))
    if aw:
        aw = [t for _, t in sorted(aw, reverse=True)[:2]]
        parts.append("Awards include " + " and ".join(aw) + ".")
    return " ".join(parts)


def step_build():
    m = people()
    works = load("works_wd.json", {})
    by_tt = {j["tt"]: j for j in jobs if j["tt"]}
    out = {}
    for j in jobs:
        for d in j["directors"]:
            q = m.get(d["name"])
            e = ENT.get(q or "")
            if not e or e.get("missing"): continue
            films = []
            for w in works.get(q, []):
                we = ENT.get(w) or {}
                kinds = [label(k) or "" for k in ids(we, "P31")]
                if not any(FILMISH.search(k) for k in kinds) or any(NOT_FILM.search(k) for k in kinds): continue
                tt = next(iter(ids(we, "P345")), None)
                y = min([y for y in (year_of(t) for t in ids(we, "P577")) if y] or [0]) or None
                t = we.get("label")
                if not t: continue
                films.append({"title": t, "year": y, "imdb": tt if (tt or "").startswith("tt") else None,
                              "short": any(re.search(r"short", k, re.I) for k in kinds) or None})
            films.sort(key=lambda f: -(f["year"] or 0))
            nm = next((x for x in ids(e, "P345") if str(x).startswith("nm")), None)
            out[d["name"]] = {
                "bio": bio_for(d["name"], e, films),
                "imdb": f"https://www.imdb.com/name/{nm}/" if nm else None,
                "wikipedia": f"https://en.wikipedia.org/wiki/{urllib.parse.quote(e['enwiki'].replace(' ', '_'))}" if e.get("enwiki") else None,
                "wikidata": f"https://www.wikidata.org/wiki/{q}",
                "films": [{k: v for k, v in f.items() if v is not None} for f in films[:40]],
            }
    target = os.path.join(ROOT, "data", "directors.json")
    doc = {"note": "Director facts from Wikidata (CC0): IMDb ids, birth year and place, awards and films directed. "
                   "Bios are generated from these facts by scripts/directors.py build; no text is copied from other sources. "
                   "Edit a director by hand under \"overrides\".",
           "checked": time.strftime("%Y-%m-%d"),
           "overrides": load(target, {}).get("overrides", {}) if os.path.exists(target) else {},
           "directors": dict(sorted(out.items()))}
    json.dump(doc, open(target, "w"), ensure_ascii=False, indent=1)
    names = {d["name"] for j in jobs for d in j["directors"]}
    print("directors.json:", len(out), "of", len(names), "directors;", sum(1 for x in out.values() if x["imdb"]), "with IMDb;",
          sum(1 for x in out.values() if x["films"]), "with films", flush=True)


{"films": step_films, "names": step_names, "people": step_people, "works": step_works, "labels": step_labels, "build": step_build}[sys.argv[1]]()
