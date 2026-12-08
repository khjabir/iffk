# IFFK 2026 Planner

A Next.js progressive web app for planning the International Film Festival of Kerala 2026. It covers all 267 films in the programme. It's built to feel like a native app on your phone: tab bar, bottom sheets, offline support, and you can install it on your home screen.

## What's inside

- **Programme**: competition, Malayalam and Indian strands, prize winners, best reviewed, retrospectives, short films and streaming picks.
- **Browse**: 15 ways to slice the programme. Section, section group, country, region, language, genre, new or classic, decade, running time, director, festival circuit (Cannes, Berlin, Venice, TIFF…), awards, rating, age guidance, and streaming service in India.
- **Film pages**:
  - Synopsis, director with photo and bio, cast and crew.
  - Trailer, ratings from IMDb, Letterboxd, MUBI, Rotten Tomatoes and TMDB, and critic review links.
  - Festival and award history.
  - Where to stream in India, the US and the UK.
  - Age guidance and content warnings.
  - Stills, links (IMDb, Letterboxd, MUBI, Wikipedia, Metacritic, JustWatch, parents guide) and similar films.
- **My festival**: Must see, Maybe and Seen lists, with your own star rating and notes. You can share the list as text or back it up and import it on another phone. It's stored on the device.
- **Schedule**: ready for the timetable (see below). It shows days, venues and your picks, and flags clashes. It also has a button that saves the whole programme for offline use.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # static site in out/
npx serve out        # or: python3 -m http.server -d out 4173
```

The build is fully static (`out/`), so you can host it on Vercel, Netlify, GitHub Pages or Cloudflare Pages. Installing and offline mode need HTTPS (localhost also works).

## Adding the schedule when IFFK publishes it

Edit `data/schedule.json`, set `"published": true`, add the screenings, then rebuild:

```json
{
  "published": true,
  "screenings": [
    { "slug": "gugu-s-world", "venue": "Kairali", "start": "2026-12-13T09:30:00+05:30", "note": "Premiere" }
  ]
}
```

`slug` is the film's URL name (`/film/<slug>/`). All slugs are in `data/films.json`. `end` is optional; if it's missing, the app uses the film's running time plus 15 minutes to detect clashes.

## Refreshing the film data

`scripts/pipeline/` holds the Python pipeline that built `data/films.json`:

1. `scrape_iffk.py` reads every category on iffk.in, following the Load more pagination, and every film page.
2. `enrich.py` matches each film on MUBI, IMDb, JustWatch (India, US, UK), Letterboxd and YouTube. It checks director, year, country and, for homage sections, cast, so ambiguous titles like "Dune" or "Hope" resolve to the right film.
3. `wikidata.py` adds IMDb ratings (official dataset), Wikipedia, Rotten Tomatoes and Metacritic IDs, and awards.
4. `build.py` merges everything into `data/films.json`.
5. `fetch_logos.py` downloads site icons (IMDb, Letterboxd, MUBI, critics' publications, streaming services) and festival logos into `public/logos/`, so they work offline.

```bash
pip install pycountry pycountry-convert unidecode rapidfuzz pillow
npm run data:refresh && npm run build
```

Notes:
- 20 new films (mostly Malayalam and Indian premieres) aren't on any film database yet, so their pages use IFFK's own details. Re-running the pipeline closer to the festival should pick more of them up.
- iffk.in's Jury Films page returned a server error when scraped, so that section is empty.
