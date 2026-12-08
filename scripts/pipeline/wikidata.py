import json, gzip, urllib.request, urllib.parse, os
E = json.load(open('enriched.json'))
ids = sorted({e['imdb']['id'] for e in E.values() if e.get('imdb')})
# IMDb ratings
R = {}
with gzip.open('raw/title.ratings.tsv.gz', 'rt') as fh:
    next(fh)
    want = set(ids)
    for line in fh:
        t, r, v = line.rstrip('\n').split('\t')
        if t in want: R[t] = {'rating': float(r), 'votes': int(v)}
print('imdb ratings', len(R))
Q = """SELECT ?imdb ?item ?article ?rt ?mc ?lbid ?mubi ?tmdb
 (GROUP_CONCAT(DISTINCT CONCAT(?awardLabel, IF(BOUND(?awy), CONCAT(" (", STR(YEAR(?awy)), ")"), "")); separator="||") AS ?awards)
 (GROUP_CONCAT(DISTINCT CONCAT(?nomLabel, IF(BOUND(?nomy), CONCAT(" (", STR(YEAR(?nomy)), ")"), "")); separator="||") AS ?noms)
 (GROUP_CONCAT(DISTINCT ?genreLabel; separator="||") AS ?genres)
 (GROUP_CONCAT(DISTINCT ?mpaLabel; separator="||") AS ?mpa)
WHERE {
 VALUES ?imdb { %s }
 ?item wdt:P345 ?imdb .
 OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
 OPTIONAL { ?item wdt:P1258 ?rt . } OPTIONAL { ?item wdt:P1712 ?mc . } OPTIONAL { ?item wdt:P6127 ?lbid . }
 OPTIONAL { ?item wdt:P7299 ?mubi . } OPTIONAL { ?item wdt:P4947 ?tmdb . }
 OPTIONAL { ?item p:P166 ?aws . ?aws ps:P166 ?award . OPTIONAL { ?aws pq:P585 ?awy . } ?award rdfs:label ?awardLabel FILTER(LANG(?awardLabel)="en") }
 OPTIONAL { ?item p:P1411 ?ns . ?ns ps:P1411 ?nom . OPTIONAL { ?ns pq:P585 ?nomy . } ?nom rdfs:label ?nomLabel FILTER(LANG(?nomLabel)="en") }
 OPTIONAL { ?item wdt:P136 ?genre . ?genre rdfs:label ?genreLabel FILTER(LANG(?genreLabel)="en") }
 OPTIONAL { ?item wdt:P1657 ?mpaI . ?mpaI rdfs:label ?mpaLabel FILTER(LANG(?mpaLabel)="en") }
} GROUP BY ?imdb ?item ?article ?rt ?mc ?lbid ?mubi ?tmdb"""
W = {}
for i in range(0, len(ids), 60):
    chunk = ids[i:i+60]
    q = Q % " ".join(f'"{x}"' for x in chunk)
    req = urllib.request.Request('https://query.wikidata.org/sparql', data=urllib.parse.urlencode({'query': q, 'format': 'json'}).encode(),
        headers={'User-Agent': 'IFFKPlanner/1.0 (personal festival planner)', 'Accept': 'application/sparql-results+json'})
    d = json.load(urllib.request.urlopen(req, timeout=90))
    for b in d['results']['bindings']:
        g = lambda k: b.get(k, {}).get('value')
        sp = lambda k: [x for x in (g(k) or '').split('||') if x]
        W.setdefault(g('imdb'), {'wikidata': g('item'), 'wikipedia': g('article'), 'rt': g('rt'), 'metacritic': g('mc'),
            'letterboxdId': g('lbid'), 'mubiId': g('mubi'), 'tmdb': g('tmdb'), 'awards': sp('awards'), 'nominations': sp('noms'),
            'genres': sp('genres'), 'mpa': sp('mpa')})
print('wikidata', len(W), 'wikipedia', sum(1 for w in W.values() if w['wikipedia']), 'awards', sum(1 for w in W.values() if w['awards']))
json.dump({'imdbRatings': R, 'wikidata': W}, open('extra.json', 'w'), ensure_ascii=False)
