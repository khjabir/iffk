# IFFK 2026 Planner

A mobile-first web app for planning the 31st International Film Festival of Kerala (11–18 December 2026). Browse all 267 films, build your shortlist, rate what you've seen and read reviews from other festival-goers. It installs on your home screen and works offline.

> Unofficial and fan-made. Not affiliated with IFFK or the Kerala State Chalachitra Academy.

## Features

- **Full programme:** every film with synopsis, cast and crew, trailer, ratings (IMDb, Letterboxd, MUBI and more), festival history, awards, age guidance and where to stream.
- **Browse 15 ways:** by section, country, language, genre, director, decade, running time, festival, rating and more.
- **My festival:** Must see, Maybe and Seen lists with your own ratings and notes, saved on your phone.
- **Match scores:** set your taste once and every film shows how likely you are to enjoy it.
- **Schedule:** the official timetable (619 screenings at 21 screens), by day and venue, with a Go button on every screening, clash warnings, your plan on My festival, and offline saving.
- **IFFK audience reviews:** ratings, reviews and hashtags from festival-goers, plus an audience favourites list.
- **Insights dashboard:** a private page with usage trends, popular films and review moderation for the organiser of this app.

## Tech stack

- [Next.js](https://nextjs.org/) 16 and React 19 (progressive web app)
- [Neon](https://neon.tech/) Postgres, connected through Vercel (optional; powers reviews and insights)
- [Vercel](https://vercel.com/) hosting (the free Hobby plan is enough)
- Google sign-in for reviewers (optional)
- Python scripts for collecting film data

## Getting started

Requires Node.js 20.9 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

To try reviews and the insights dashboard locally without any account, run `npm run dev:db`. This uses a small built-in database stored in `.localdb/`.

## Deployment

1. Import the repository into Vercel as a Next.js project.
2. In the Vercel project, go to **Storage → Create Database → Neon** (free plan, region near India) and connect it to **Production** and **Preview**.
3. Add the environment variables below.
4. Redeploy.

The database tables are created automatically on first use. Without a database, the app still works; reviews and insights stay hidden.

### Environment variables

| Name | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Added by Vercel | Database connection. A prefixed name such as `IFFK_DATABASE_URL` also works. |
| `ADMIN_KEY` | Yes | Passcode for the insights dashboard. Use a long one. |
| `ADMIN_PATH` | Recommended | Secret address of the dashboard, e.g. a few words joined with hyphens. Without it, the dashboard is at `/admin`. |
| `GOOGLE_CLIENT_ID` | Optional | Turns on Google sign-in for reviewers. See [Google sign-in](#google-sign-in). |
| `REVIEWS_ALWAYS_OPEN` | Optional | Set to `1` to allow reviews before films have screened. |

Set each one for **Production** and **Preview**, then redeploy.

### Google sign-in

Optional and free, but needed for trustworthy numbers: only **verified** reviews (written while signed in with Google) count towards a film's IFFK audience score and the audience favourites list. Reviews posted without sign-in are still shown, marked **Unverified**. When someone signs in on the phone they reviewed from, their earlier reviews become verified. With sign-in turned on, new reviews need it.

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and set up the **Google Auth Platform** (OAuth consent screen): choose **External**, then **Publish app**.
2. Create a **Web application** client and add your site addresses under **Authorized JavaScript origins**.
3. Copy the Client ID into `GOOGLE_CLIENT_ID` in Vercel and redeploy.

### Backups

A GitHub Action (`.github/workflows/backup.yml`) saves an encrypted copy of the database every night and keeps it for 30 days. To turn it on, add two repository secrets in GitHub (**Settings → Secrets and variables → Actions**):

- `BACKUP_DATABASE_URL`: the database connection string without pooling (in Neon: **Connect**, with connection pooling off)
- `BACKUP_PASSPHRASE`: a long passphrase. Keep it in your password manager; it's needed to open the backups.

Restore steps are at the top of the workflow file.

## Search engines

The site is set up to be found for searches such as "IFFK 2026", "31st IFFK" and "International Film Festival of Kerala":

- Every page has a title and description that use those terms; film pages say "<film> (<year>) by <director>" plus the section and festival name.
- `/sitemap.xml` lists the home page, the film list, schedule, browse pages and every film page, and `/robots.txt` points to it. Personal pages (My festival, Profile, Your taste) and `/api/` are kept out of search.
- Structured data (schema.org) describes the site, the festival (dates, venue city, organiser) on the home page, and each film (director, cast, country, language, runtime, links to IMDb and Letterboxd) on its page.
- Link previews on WhatsApp, X and Facebook use `public/og.png` for the site and the poster for each film.
- Settings live in `lib/site.ts` (name, description, keywords).

The public address comes from `NEXT_PUBLIC_SITE_URL`; if it isn't set, Vercel's production address is used. Set it in Vercel if you add a custom domain.

After deploying:

1. Open [Google Search Console](https://search.google.com/search-console), add the site as a URL-prefix property and choose the HTML tag method. Copy the `content` value into a Vercel environment variable `GOOGLE_SITE_VERIFICATION`, redeploy, then click Verify.
2. In Search Console, open Sitemaps and submit `sitemap.xml`. Then use URL Inspection on the home page and click Request indexing.
3. Open [Bing Webmaster Tools](https://www.bing.com/webmasters) and import the site from Search Console (this also covers DuckDuckGo and Yahoo). If you verify separately, put Bing's code in `BING_SITE_VERIFICATION`.
4. Links help ranking most: share the site in IFFK groups, film society pages and social posts, and ask anyone writing about the festival to link to it.

## Insights dashboard

Open `https://<your-site>/<ADMIN_PATH>/` and enter the `ADMIN_KEY` passcode. It shows usage trends, the most popular and fastest rising films, audience opinions, review moderation, bans and CSV exports.

## Updating content

### The festival schedule

`data/schedule.json` holds the official timetable: `screenings` (film slug, venue, start time in IST, and an `id`), `events` (film promotions, masterclasses, the closing ceremony), and `venues` (area, address and a map link for each screen). It was read from IFFK's schedule PDF, which is images only: each card was found on the page and read with OCR, matched to a film in `data/films.json`, and every time and doubtful title was then checked by eye against the PDF. Late shows (1–2 AM) count towards the festival day before, as they do in the PDF.

```json
{ "id": "eko@1212-1805@kairali", "slug": "eko", "venue": "Kairali", "start": "2026-12-12T18:05:00+05:30" }
```

If IFFK changes a time, edit the screening (keep its `id` if it's the same screening, so people's picks stay attached; give it a new `id` if it's a different one, and the app tells people who picked the old one to choose again). Then rebuild and deploy. Saved lists aren't affected.

### Opening and closing films, and section codes

Opening and closing films are marked in `data/highlights.json` by slug (Fjord is the opening film), and get a badge across the app and a spotlight on the home page. World premieres (films shown publicly for the first time anywhere at IFFK 2026) are listed under `worldPremiere` in the same file, with a news source for each under `sources`; they get a cream "World premiere" band on the poster, a chip in lists and a badge on the film page. Each section has a short code shown on posters (IC for International Competition, WC for World Cinema, MCT for Malayalam Cinema Today and so on); the full list is in `lib/sections.ts`. Rebuild after changing either.

### Posters and cinema release dates

To replace a film's poster, add a 2:3 image to `public/img/p-sm` (240 px wide) and `public/img/p-lg` (480 px wide) and point to it from `data/posters.json`. An Indian theatrical release date goes in `data/releases.json` and shows under "Where to watch" on the film's page: "In cinemas from…" before the date, "Released in cinemas on…" after it. Both files are kept when film data is refreshed.

### Refreshing film data

```bash
pip install pycountry pycountry-convert unidecode rapidfuzz pillow
npm run data:refresh
npm run build
```

### Fixing a wrong film match

If a film shows details for the wrong film, add its correct IMDb ID to `data/overrides.json`, keyed by the film's `iffkId` from `data/films.json`:

```json
"MTI3MTI4NzA4LjA4": { "title": "C.I.D", "imdb": "tt0257461" }
```

Then run `npm run data:fix && npm run build`.

Don't delete `data/slug-registry.json`. It keeps film addresses stable so people's saved lists keep working.

## Project structure

```
app/          Pages and API routes
components/   Interface components
lib/          Shared logic (saved lists, taste matching, tracking)
data/         Film data, schedule and overrides
public/       Images, logos, service worker
scripts/      Film data collection
docs/         Technical notes
```

### Free YouTube uploads and disc editions

`data/watch-extra.json` adds ways to watch that JustWatch doesn't list. Under `free`, add full films on YouTube only when the uploader is the rights holder, a licensed broadcaster (for example Mosfilm or BBC Persian), or the film is in the public domain. Never add unofficial uploads. Under `discs`, add Blu-ray, 4K and DVD editions, linking to the publisher's own shop page where possible and noting the region. Films with a free YouTube link count as "YouTube" in the Streaming in India filter.

### Director profiles

Film pages show a short bio for each director, the other films they directed, and links to their IMDb and Wikipedia pages. The data comes from Wikidata (CC0) and lives in `data/directors.json`. The bios are written by the script from facts (birth year and place, first feature, major awards); no text is copied from Wikipedia or anywhere else. Directors who aren't on Wikidata get a "Find on IMDb" search link instead. To refresh it, run each step in order (each one can be stopped and run again; lookups are cached in `out/dir/`):

```
python3 scripts/directors.py films
python3 scripts/directors.py names
python3 scripts/directors.py people
python3 scripts/directors.py works
python3 scripts/directors.py labels
python3 scripts/directors.py build
```

To correct a director by hand, add their name under `overrides` in `data/directors.json` with any of `bio`, `imdb`, `wikipedia` or `films`; the build step keeps overrides.

### Private ratings

When someone marks a film as seen and gives it stars, those stars stay on their phone and, if they share usage data, are counted under their device ID. They feed the insights dashboard. A film page also shows them as a separate line ("★ 4.3 from 6 private star ratings by app users") once 5 or more phones have rated it (`APP_MIN` in `app/api/reviews/route.ts`). They never count towards the verified IFFK audience score or the audience favourites.

## Privacy

- Lists, ratings, notes, chosen screenings and taste are stored on the user's device. When someone signs in with Google, they are also synced to their account (table `lists`, one row per account) so they appear on every device they sign in on. Each film keeps its most recent change, so edits on two devices merge instead of overwriting each other. Signing out keeps the lists on the device.
- The app records usage (screens opened, films viewed, shortlists, ratings, screenings picked, searches, device type and where people came from) under a random device ID, linked to the Google account for people who sign in. Anyone can switch it off in Profile → Your data. The full policy is at `/privacy/` (`app/privacy/page.tsx`), linked at the bottom of the profile page.
- Feedback sent from the profile page (suggestions, problems, thank-yous) is stored in the `feedback` table and shown only on the insights page, with the email the person chose to leave for a reply.
- Public reviews show only the reviewer name. Email addresses from Google sign-in are visible only on the insights dashboard.

## Further reading

[docs/TECHNICAL.md](docs/TECHNICAL.md) covers how reviews are protected from abuse, free-plan limits, performance, image quality, data safety and the data pipeline in detail.

## Credits

Film information comes from [iffk.in](https://iffk.in), IMDb, Letterboxd, MUBI, JustWatch, Wikidata and YouTube. All film titles, images and trailers belong to their respective owners.
