# IFFK 2026 Planner: technical notes

In-depth notes for maintainers. For setup and everyday use, see the [README](../README.md).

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

## Backend: usage insights and audience reviews

The app has a small backend, built from Vercel Functions (the `/api` routes) and a free Postgres database. It powers three things:

- **IFFK audience on every film page:** the average rating and star spread from festival-goers using the app, how many have it on their shortlist, and written reviews with a name. Rating, private thoughts and public review are one thing: marking a film Seen (or tapping Rate & review) opens a single "Your take" sheet, and a switch decides whether your words stay private or are posted with your name. There's one review per person per film, editable and removable. People can delete their own public review from the review sheet or from Profile → Your reviews; their rating and words stay on the phone as a private note. Deletes are soft: the review disappears from the app but is kept, with its edit history, and can be restored from the admin page. Each review can be edited once (posting again after deleting counts as that edit); the earlier version is kept, and edited reviews show "edited". Changing a rating elsewhere in the app doesn't change a posted review. All reviews from a phone appear under one reviewer name, set with the first review (or in Profile, opened from the round avatar button on the home page and on My festival). It can be changed once, and the new name replaces the old one on every past review; the server enforces this. Quick hashtag suggestions change with the star rating (for example #Masterpiece for 5 stars, #TooSlow for 2). Only these suggested tags are counted: anonymously from private notes, and always from public reviews. The film page shows the most used tags, and the admin page shows tag trends and a reviewers table. Links are blocked, posting is rate-limited, and a review reported by 3 different people is hidden until you check it.
- **Usage tracking:** each phone gets a random id; no raw IPs are stored. Signed-in people's devices are linked to their Google account, as the privacy policy (`/privacy/`) says. The app records screens opened, film views, trailer plays, Must see / Maybe / Seen / Not interested picks, ratings, screenings picked, searches, filters, taste profiles, the device and browser (from the user agent), and where each person first came from (`utm_source`, the referring site, the home-screen icon or direct). People can switch it off in Profile → Your data. Events are sent in batches every ~15 seconds and when the app goes to the background, so they survive patchy networks and use very few requests. Phones with usage sharing switched off send nothing.
- **Insights dashboard at a secret address:** set `ADMIN_PATH` in Vercel (see below); protected by a passcode. Tabs: Overview, Films, Audience, Reviews, Safety & data.
  - Headline numbers.
  - Views and active people per day, and browsing by hour.
  - A sortable film table: buzz, views, people, Must see, Maybe, Seen, Not interested, trailer plays, audience rating, reviews, shortlist rate.
  - Films rising in the last 24 hours, and the most skipped films.
  - Audience vs critics, and interest by section, language, country and genre.
  - What the audience loves and avoids, top searches and searches with no results, and popular filters.
  - Review moderation (hide, show, delete) and CSV export of every table for later analysis.

### Switching it on (Vercel Hobby, free, about 1 minute, no code)

1. Deploy this project folder to Vercel as a normal Next.js project, either with `vercel --prod` from the folder or by pushing to Git. Don't deploy only the old `out/` folder: it has no backend.
2. In the Vercel dashboard open the project, then **Storage → Create Database → Neon (Postgres) → Free plan**. Pick a region close to Kerala (Singapore, or Mumbai if offered).
3. Connect it to the project for **Production** (and **Preview** if you test on preview links). Vercel adds `DATABASE_URL` itself; a custom prefix such as `IFFK_DATABASE_URL` also works.
4. Add an **`ADMIN_KEY`** environment variable (a long passcode, for Production and Preview). On Vercel the admin page only opens with it; nobody can claim the admin page by visiting first. A passcode saved from the admin page before this change keeps working.
5. Add an **`ADMIN_PATH`** environment variable (Production and Preview): the secret address of the insights page, for example a few words only you would put together, joined with hyphens. The page then opens only at `https://<your-app>/<ADMIN_PATH>/`; `/admin` and every other address show "page not found". The address isn't written in the code or the built files, so it stays private even if the repository is public. Without `ADMIN_PATH` the page stays at `/admin`.
6. **Redeploy**, then open `https://<your-app>/<ADMIN_PATH>/` and enter the passcode.

The tables are created automatically on first use. Until a database is connected, all of this stays hidden and the app works exactly as before.

### Lists saved before the backend existed

Phones that saved Must see / Maybe / Seen lists, ratings or a taste profile before the database was connected send them once, a few seconds after the app opens (`/api/sync`). Only data the server doesn't have yet is filled in, nothing is overwritten, and no usage events are written, so daily charts and "added today" counts stay accurate while "on shortlists now", audience ratings in insights and taste trends include them. Phones with usage sharing switched off don't send anything.

### Security and fair reviews

What protects the reviews and the free-plan limits:

- **Admin:** passcode only from `ADMIN_KEY` on Vercel; 10 wrong passcodes from a network lock it out for 15 minutes; constant-time comparison.
- **Reviews only after screenings, unless signed in (production only):** reviews posted with Google sign-in can be posted any time, since people may have seen a film at another festival, in cinemas or online. Without sign-in (when `GOOGLE_CLIENT_ID` isn't set), public reviews for a film open an hour after its first listed screening; before the schedule is published, when the festival opens (`festival.start` in `data/schedule.json`, 11 Dec 2026, 9:00 IST). Preview and local builds stay open for testing. Set `REVIEWS_ALWAYS_OPEN=1` to switch this off, or `REVIEWS_GATE=1` to test it on a preview.
- **Public numbers come from reviews only:** the IFFK audience score, star spread and hashtags on film pages are built from visible reviews (signed-in ones when Google sign-in is on), never from anonymous usage data. Several reviews from the same phone count as one vote.
- **Favourites can't be pushed by a small group:** one vote per phone, signed-in reviews only (with Google on), and the minimum number of reviews rises with activity (5, up to 15).
- **Reports can't be faked:** reporting needs the same sign-in as posting, each reporter has a daily limit, you can't report your own review, and a review is only hidden automatically after 3 reporters on at least 2 different networks report it. Restore it from the admin page.
- **Fake accounts:** at most 3 Google accounts per phone (signing out doesn't reset this). The admin Reviewers table flags reviewers who share a phone (strong sign) or a network (common on festival Wi-Fi, only a hint). Ban a person, phone or network from any review or reviewer; their reviews are hidden and they can't post, report or sign in.
- **Hold queue:** reviews with abusive words (common English and Malayalam ones built in, add your own) wait for approval. You can also hold each person's first review, or all reviews (admin → Safety).
- **Reserved names:** names like "IFFK Official", "KSCA", "Jury" or "Moderator" are refused; you can rename any reviewer from the admin page.
- **Flood protection:** usage events are capped per phone and per network each day, and stop being stored above 850 MB so reviews keep working under Neon's 1 GB limit (storage is shown on the admin page).
- **Networks, not addresses:** per-network limits count an IPv6 caller by its /64 block (what one home or phone connection owns), since one connection can rotate through billions of addresses inside it. IPv4 counts the address.
- **Everything else that writes has a ceiling too:** feedback (15 per phone, 60 per network and 1,000 in total a day), Google sign-in (20 a day per account, 300 per network; an account keeps its 10 newest sessions), account list sync (3,000 a day per account; 600 KB per copy), and the one-time catch-up sync (3 per phone, 300 per network). Above 920 MB, feedback, catch-up syncs and new synced copies pause, so the last ~100 MB stays free for reviews.
- **Cache can't be skipped:** the cached public endpoints (film reviews, audience favourites) refuse unknown query parameters, so random parameters can't turn every request into a database query.
- **Suggested extra layer:** one Vercel Firewall rate-limiting rule (free on Hobby, one rule per project) on `/api/`, for example 120 requests a minute per IP, returning 429. It stops request floods before they use function time.
- **CSV exports** neutralise cells that would run as spreadsheet formulas. "All events" exports the chosen period, up to 35,000 rows.

Recommended one-time setup:

1. **Nightly backup** (Neon Free can only rewind 6 hours): in GitHub → Settings → Secrets and variables → Actions add `BACKUP_DATABASE_URL` (the database connection string) and `BACKUP_PASSPHRASE`. The workflow in `.github/workflows/backup.yml` then saves an encrypted copy every night for 30 days; restore steps are at the top of that file. Keep the passphrase safe; without it the backups can't be opened.
2. **Vercel firewall** (free; Hobby allows 3 custom rules, one of which can rate-limit): add a rate-limit rule for `POST` requests to paths starting with `/api/reviews`, `/api/reviewer` or `/api/auth`, for example 30 requests per minute per IP, with the action *Deny* or *Challenge*. Leave `/api/track` out: the whole venue may share one Wi-Fi address, and the app already limits usage events per phone and network. During an attack, turn on *Attack Challenge Mode*.
3. **Separate test data:** point Preview at a Neon branch instead of the production database, so testing never mixes with festival data.

### Keeping reviews authentic

- **Phone only, unless signed in.** With Google sign-in on, every public review belongs to a verified account, so signed-in people can post from a phone or a computer (they may have seen the film elsewhere). Without sign-in, public reviews can only be posted from a phone. On the phone, the app also refuses a computer pretending to be one (Chrome DevTools device mode is caught by its wide browser window and desktop graphics card) and, where the browser makes it detectable, a private or incognito window (Safari and Firefox; Chrome deliberately hides incognito). The server repeats the phone check on every review. Rating and private notes work everywhere.
- These checks stop casual abuse, but a determined person can fake a browser. For real verification, turn on **Sign in with Google** (free, no email service needed). Every reviewer is then a Google account: one name, one review per film, the same reviews on any phone, and a fresh incognito window can't create a new reviewer. Reviews a phone posted before signing in move to the account. Email addresses are stored for your moderation only and never shown in the app.

#### Turning on Sign in with Google (about 10 minutes, free)

1. Open [Google Cloud Console](https://console.cloud.google.com/), create a project (any name, e.g. "IFFK planner").
2. Go to **Google Auth Platform** (APIs & Services → OAuth consent screen). Fill in the app name and your support email, choose **External** as the audience, then **Publish app** so it's in production. The app only asks for name and email, which needs no Google review.
3. Go to **Clients → Create client → Web application**. Under **Authorized JavaScript origins** add each address the app runs on, for example `https://your-app.vercel.app`, the branch preview `https://iffk-git-backend-jabir-k-hs-projects.vercel.app`, and `http://localhost:3000` for local testing. No redirect URI or client secret is needed.
4. Copy the **Client ID** (ends in `.apps.googleusercontent.com`). In Vercel → Settings → Environment Variables add `GOOGLE_CLIENT_ID` with that value for **Production** and **Preview**, then redeploy.

Preview links with a random hash in the address won't work with Google, because each address has to be listed in step 3; use the branch link. To switch sign-in off again, delete the variable and redeploy.

### IFFK audience favourites

Once a film has 5 or more public reviews it is ranked in **IFFK audience favourites** (Browse → From festival-goers, and `/audience`). The home page shows the list once at least 5 films qualify. Films with few reviews are weighed towards the overall average, so five perfect scores can't outrank forty reviews averaging 4.8. The ranking updates every few minutes.

### Does it fit the free plans?

- **Vercel Hobby:** 1,000,000 function calls a month. Pages stay static, and only tracking batches, review posts and review reads call functions. Review lists are cached at Vercel's edge for 30 seconds, so a popular film costs almost nothing. Hobby is for non-commercial, personal use, which fits a free fan-made guide.
- **Neon Free:** 1 GB storage and 100 compute hours a month. One event row is ~100 bytes, so millions of events fit. The database sleeps when idle; the first request after a pause takes about a second.
- **Vercel Web Analytics** (optional, separate) keeps only one month of data and has no custom events on Hobby. That's why the app keeps its own records, which you can export after the festival and keep for next year.

### Running locally with a database

`npm run dev:db` (or `npm run build && npm run start:db`) uses an embedded Postgres saved in `.localdb/`. No account is needed.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm run build && npm start   # production build (pages are pre-rendered; /api runs as functions)
```

Deploy on Vercel (see the backend section). Installing the app and offline mode need HTTPS; localhost also works.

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
- **Persistent storage:** the app asks the browser to keep its storage. Installing the app to the home screen protects it from Safari's 7-day cleanup of website data. **Back up list** in Profile exports a file you can import on any phone.

**Don't delete `data/slug-registry.json`.**

## Moving to a new web address

Phones keep lists, taste and settings per address, so a new domain would start empty for anyone not signed in. The app carries them across:

1. In Vercel → Settings → Domains, add the new domain (e.g. `iffk.app`). Keep the old `*.vercel.app` address working; don't set it to redirect, or people's saved data stays behind.
2. In Google Cloud → Clients → your web client, add the new address under **Authorized JavaScript origins** (keep the old one).
3. In Vercel → Environment Variables (Production), set `NEXT_PUBLIC_SITE_URL` to the new address (`https://iffk.app`) and `NEXT_PUBLIC_MOVE_FROM` to the old host (`31iffk.vercel.app`; several can be separated by commas). Redeploy.

From then on, opening the old address sends people to the same page on the new one, with their saved data in the part of the link after `#` (browsers never send that to a server). The new address saves it before the app starts, or merges it film by film if they had already started a list there, and shows a one-time note. Signed-in people sign in once more on the new address. Home-screen icons keep pointing at the old address, which keeps forwarding. The code is in `lib/move.ts` and `components/move.tsx`.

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
