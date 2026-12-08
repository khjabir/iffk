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
- **Your taste and match scores**: on the Your taste screen (from My festival or the home card) you can mark what you love and what you avoid.
  - **What you can set:** languages, genres, countries, regions, directors, actors, production houses (202 films have them), festivals you trust and IFFK sections, plus new or classic, maximum running time, how much audience ratings matter, and content warnings to avoid.
  - **Learning from your list:** the app also learns from your Must see, Maybe and Seen picks and your star ratings.
  - **Where scores appear:** every film gets a match percentage and a label (Strong match, Good match, Worth a look, Not your usual), with the reasons behind it. On the film page it shows as a panel; in lists, as a chip. There's also a "Best match for you" sort and a "Picked for you" shelf on the home screen.
  - **Where it's stored:** your taste is saved on the device with your picks and included in backups.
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

## Speed on slow networks

Measured on a phone-sized screen with a 4× slower CPU:

| | Slow 3G | Fast 3G |
|---|---|---|
| Home, first visit | main content 1.6 s, 310 KB | 0.6 s |
| Film page, first visit | main image 2.8 s | 0.75 s |
| Any page, repeat visit | 0.1–0.35 s (served from the phone) | same |

How it stays light:
- Images are local WebP files that load only when they come on screen, over a colour placeholder.
- The main poster and backdrop on a film page load first.
- Film pages aren't prefetched in the background; only the five tabs are.
- Search-only text (cast, synopsis) loads only when you open Search.
- Off-screen rows and shelves skip rendering work, so long lists scroll smoothly.
- The service worker caches everything you open, and **Schedule → Save programme offline** caches every film page and poster.

## Image quality

Every image comes in two sizes, and each phone downloads only the one its screen needs: 2× screens get the smaller file, 3× screens (recent iPhones and Pixels) get the larger one. Nothing is ever upscaled.

Compared with a perfect resize of the original, typical images score 37–39 dB PSNR, which is visually identical. The worst case (a grainy, hand-drawn poster) loses only a little softness on strongly coloured edges at 3× zoom. Logos are 128 px (site icons) and 108 px tall (festival marks), so they stay crisp on 3× screens.

## Your saved picks are safe

Must see, Maybe, Seen, star ratings, notes and chosen screenings are stored only on the phone (localStorage). Updates to the programme or the schedule never write to them.

- **Fixed URL names:** `data/slug-registry.json` locks each film's URL name the first time it's assigned, so refreshing the data never renames a film.
- **Re-attaching picks:** each saved pick also remembers the film's IFFK id and title. If a film's URL name ever changed anyway, the pick is moved to the right film automatically.
- **Removed films:** if IFFK drops a film you saved, the pick is kept and listed under "No longer in the programme" on My festival until you remove it.
- **Changed screening times:** if IFFK moves a screening you chose, your Must see / Maybe pick stays. The Schedule tab tells you the time changed so you can pick again.
- **Unreadable data:** stored data that can't be read is copied to a backup key instead of being overwritten. The last good copy is also kept.
- **Persistent storage:** the app asks the browser to keep its storage. Installing the app to the home screen protects it from Safari's 7-day cleanup of website data. **Back up list** on My festival exports a file you can import on any phone.

**Don't delete `data/slug-registry.json`.**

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
5. `optimize_images.py` downloads every poster, backdrop, still and director photo once and re-encodes it as a small WebP sized for phones (posters average 13 KB instead of IFFK's 800 KB originals), with a dominant colour for placeholders.
   Trailers found on YouTube (`trailers.py`) are accepted only when the video names this film's director, a lead actor, its original-language title, its production company, or a festival from its own festival history. A matching title alone is never enough. Films without a verified trailer show none, plus a link to search YouTube.
6. `fetch_logos.py` downloads site icons (IMDb, Letterboxd, MUBI, critics' publications, streaming services) and festival logos into `public/logos/`, so they work offline.

```bash
pip install pycountry pycountry-convert unidecode rapidfuzz pillow
npm run data:refresh && npm run build
```

### Correcting a match

If a film is matched to the wrong record, or not matched at all, add its IMDb ID to `data/overrides.json`, keyed by the film's `iffkId` (find it in `data/films.json`):

```json
"MTI3MTI4NzA4LjA4": { "title": "C.I.D", "imdb": "tt0257461", "note": "C.I.D. Nazir (1971, P. Venu)" }
```

Then run `npm run data:fix && npm run build`. Only the overridden films are re-fetched. Letterboxd, MUBI, JustWatch, ratings, Wikipedia and the trailer are all derived from the confirmed IMDb record. You can also pin a trailer with `"trailer": "<YouTube id>"`, or hide one with `"trailer": ""`. Full refreshes keep these corrections.

Notes:
- 19 new films (mostly Malayalam and Indian premieres) aren't on any film database yet, so their pages use IFFK's own details. Re-running the pipeline closer to the festival should pick more of them up.
- iffk.in's Jury Films page returned a server error when scraped, so that section is empty.
