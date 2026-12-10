"""Look again for YouTube trailers of films that have none.

Uses the same evidence rules as the main pipeline (trailers.find: director, actor, original title, producer or
festival channel must match), with fresh searches instead of cached ones, since trailers keep appearing.

  python3 scripts/pipeline/fill_trailers.py                # search, print what it found, write trailers_found.json
  python3 scripts/pipeline/fill_trailers.py --apply        # also add them to data/films.json and data/overrides.json

Overrides keep the trailers when the full pipeline runs again.
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(__file__))
import enrich, yt, trailers

yt.http = lambda url, data=None, headers=None, **k: enrich.http(url, data, headers, cache=False)  # fresh results

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
FILMS = os.path.join(ROOT, "data", "films.json")
OV = os.path.join(ROOT, "data", "overrides.json")
OUT = os.path.join(os.path.dirname(__file__), "trailers_found.json")
OUT2 = os.path.join(os.path.dirname(__file__), "trailers_found_wide.json")


def main(apply=False):
    data = json.load(open(FILMS, encoding="utf-8"))
    skip = set(json.load(open(OUT, encoding="utf-8"))) if "--wide" in sys.argv and os.path.exists(OUT) else set()
    missing = [f for f in data["films"] if not f.get("trailer") and f["slug"] not in skip]
    print(f"{len(missing)} films without a trailer", flush=True)
    found = {}
    for i, f in enumerate(missing, 1):
        film = {
            "title": f["title"],
            "original": f.get("originalTitle"),
            "year": f.get("year"),
            "directors": [d["name"] if isinstance(d, dict) else d for d in f.get("directors") or []],
            "cast": [c["name"] if isinstance(c, dict) else c for c in f.get("cast") or []][:8],
            "studios": f.get("studios") or [],
            "festivals": list({x["event"] for x in f.get("festivals") or [] if x.get("event")}),
        }
        d0 = film["directors"][0] if film["directors"] else ""
        extra = [f'{film["title"]} teaser', f'{film["title"]} {d0}'.strip()] + ([f'{film["original"]} {d0}'.strip()] if film["original"] and film["original"] != film["title"] else [])
        try:
            r = trailers.find(film, extra_queries=extra if "--wide" in sys.argv else ())
        except Exception as e:  # one bad page shouldn't stop the run
            print(f"  ! {f['title']}: {e}", flush=True)
            r = None
        if r:
            found[f["slug"]] = {**r, "iffkId": f.get("iffkId"), "film": f["title"]}
            print(f"[{i}/{len(missing)}] {f['title']}: {r['title']} ({r['channel']}) <- {', '.join(r['evidence'])}", flush=True)
        else:
            print(f"[{i}/{len(missing)}] {f['title']}: none", flush=True)
        time.sleep(1.2)
    out = OUT2 if "--wide" in sys.argv else OUT
    json.dump(found, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"\nfound {len(found)} of {len(missing)}; written to {out}")
    if apply:
        add(found)


def add(found):
    """Put found trailers into films.json (as the pipeline would) and pin them in overrides.json."""
    data = json.load(open(FILMS, encoding="utf-8"))
    ov = json.load(open(OV, encoding="utf-8")) if os.path.exists(OV) else {}
    for f in data["films"]:
        r = found.get(f["slug"])
        if not r or f.get("trailer"):
            continue
        f["trailer"] = {"kind": "youtube", "id": r["id"], "source": "YouTube search", "note": r["title"],
                        "channel": r.get("channel"), "evidence": [x.split(":")[0] for x in r.get("evidence", [])]}
        key = r.get("iffkId")
        if key:
            o = ov.setdefault(key, {"title": f["title"]})
            o.setdefault("trailer", r["id"])
    json.dump(data, open(FILMS, "w", encoding="utf-8"), ensure_ascii=False)
    json.dump(ov, open(OV, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"added {len(found)} trailers to films.json and overrides.json")


if __name__ == "__main__":
    if "--add-only" in sys.argv:  # apply an earlier run's trailers_found.json after checking it
        add(json.load(open(OUT, encoding="utf-8")))
    else:
        main(apply="--apply" in sys.argv)
