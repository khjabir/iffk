"""YouTube search with full result metadata (title, channel, description snippet, age, length)."""
import json, re, urllib.parse, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from enrich import http

def _walk(o, out):
    if isinstance(o, dict):
        if "videoRenderer" in o:
            out.append(o["videoRenderer"])
        for v in o.values():
            _walk(v, out)
    elif isinstance(o, list):
        for v in o:
            _walk(v, out)

def _text(x):
    if not x: return ""
    if "simpleText" in x: return x["simpleText"]
    return "".join(r.get("text", "") for r in x.get("runs", []))

def search(q):
    s = http("https://www.youtube.com/results?" + urllib.parse.urlencode({"search_query": q, "hl": "en", "gl": "IN"}), headers={"Accept-Language": "en"})
    if not s: return []
    m = re.search(r"var ytInitialData\s*=\s*(\{.+?\});</script>", s, re.S)
    if not m: return []
    vids = []
    _walk(json.loads(m.group(1)), vids)
    out = []
    for v in vids:
        snip = " ".join(_text(d.get("snippetText")) for d in v.get("detailedMetadataSnippets", []) or []) or _text(v.get("descriptionSnippet"))
        out.append({"id": v.get("videoId"), "title": _text(v.get("title")), "channel": _text(v.get("ownerText") or v.get("longBylineText")),
                    "desc": snip, "age": _text(v.get("publishedTimeText")), "length": _text(v.get("lengthText"))})
    return [o for o in out if o["id"]]

if __name__ == "__main__":
    for r in search(" ".join(sys.argv[1:]))[:8]:
        print(json.dumps(r, ensure_ascii=False)[:400])
