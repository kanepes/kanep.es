# kanep.es

Short-link and landing page domain for Kaņepes Kultūras centrs.

## Purpose

- URL shortening for event promotions, ticket links, campaigns
- Event landing pages
- Domain: `kanep.es` bought on GoDaddy

## URLs

| Short URL | Destination |
|-----------|------------|
| `kanep.es/vasara` | kanepes.lv/lv/notikumi/vasaras-koncerti-26/ |
| `kanep.es/pass` | lolo.id abonement page |
| `kanep.es/pilnais` | lolo.id abonement page |
| `kanep.es/sofasessions` | kanepes.lv/notikumi/sofa-sessions/ |
| `kanep.es/sofasessions-en` | kanepes.lv/notikumi/sofa-sessions-en/ — **printed EN QR** (`qr-codes/sofasessions-en.png`); never delete |
| `kanep.es/khans-flesh`  | kanepes.lv/en/notikumi/khans-flesh (EN-only promo) |
| `kanep.es/donations`    | kanepes.lv/atbalsti/ |
| `kanep.es/klara`        | Klara safer-space anonymous report form (Notion) |
| `kanep.es/apmeklejums` | **Hosted page** (not a redirect): ERAF visitor check-in — see section below |
| `kanep.es/apmeklejums/print` | A4 sheet with the QR code for the entrance |
| `kanep.es/eraf`         | kanepes.lv/notikumi/kopienu-kulturas-centrs/ — ERAF 4.3.2.0/1/25/A/044 project page; **QR on the building plāksne** (Skolas 15). Never delete; repoint when the new website launches. Bare URL on purpose (`/lv/…` renders but returns HTTP 404). QR: `qr-codes/eraf.{svg,png}` |
| `kanep.es/kapec`        | Notion public page "Kāpēc mēs jautājam, kas tu esi?" (explains the check-in) |
| `kanep.es/rmw26`       | **Hosted page**: Riga Music Week Showcase @ KKC (6.11.2026) application — kanepes.lv-styled wrapper around the Notion form embed (`kanepes.notion.site/ebd/0eb2ff20…`; plain notion.site URLs refuse iframing, `/ebd/` allows it). Source `src/rmw26.html`, font `public/assets/fonts/BravoRG.*` |
| `kanep.es/sahs`        | **Hosted page** (noindex while draft): Šaha klubs — club description + donate button (cause SAHA_KLUBS) + transparency block, Sofa Sessions-style. Source `src/sahs.html`. Currently a MAKETS (yellow banner, disabled button) until texts + LinkPay URL are approved; then drop banner/noindex, set button href to LinkPay |
| `kanep.es/ziemassvetki` (short: `/zsv`) | **Hosted page** (noindex): KKC Ziemassvētki 22.12.2026 — personal invitation, RSVP, guest bar shifts, performances, team Secret Santa. See section below |
| `atbalsti.kanep.es` | kanepes.lv/atbalsti/ (subdomain via Vercel `has` matcher) |

To add a new short link: edit `redirects` in `vercel.json` → push (auto-deploy) or `vercel --prod`.
Push straight to `main` (decided 2026-11-10): sole maintainer, so a PR adds no review. GitHub's "changes through a pull request" rule is bypassed with a warning, and that's expected.

## Project Structure

```
kanep.es/
├── vercel.json          # redirects, rewrites, headers; outputDirectory = public
├── package.json         # npm run build = check config + generate public/ from src/
├── content/config.json  # ALL editable texts/questions for /apmeklejums (no code needed)
├── src/                 # page templates (apmeklejums, print, pieklustamiba, privatums), app.js, style.css
├── public/              # served files: assets/ (qr.svg, es-lidzfinanse.svg, nap2027.svg) + generated html (gitignored)
├── api/                 # Vercel functions: events-today.js, submit.js
├── lib/                 # config.js, validate.js, store/{index,notion,mock}.js
├── scripts/             # check-config.js, build.js, dev-server.js, make-qr.py
├── docs/                # apmeklejums.md (runbook LV), privatums.md, pieklustamiba.md
└── CLAUDE.md
```

**Important:** `outputDirectory` is `public/` — repo files like this CLAUDE.md are no longer served at kanep.es/CLAUDE.md.

## Apmeklējuma uzskaite (ERAF project 4.3.2.0/1/25/A/044) — `kanep.es/apmeklejums`

Anonymous visitor self-identification for the ERAF target groups. One QR code for all events; the page lists
today's events from Notion, the visitor ticks age band / groups / lives-in-Latvia, answers land in Notion.
Full runbook (LV, incl. how to edit texts without code and the Vercel/Notion setup): `docs/apmeklejums.md`.

- **Notion DBs** (under ERAF project page `e47ed3a0-b7d9-4799-b156-b435aae8be8b`):
  - "ERAF pasākumi" — database `9a76a854-1668-4b17-84ae-0406272d84b6`, data source `10a4ca95-ce7e-4fb8-8ed7-cea99d4966c7`.
    One row per event (`Kods` EP-n auto, `Datums` with time, `Aktīvs`). Rollups: Atbilžu skaits, Bērni, Jaunieši,
    Invaliditāte, Imigranti un bēgļi, Latvijā %, Aptvērums %, Kioska saite.
  - "Atbildes (apmeklējums)" — database `bfe8ddb4-2cc5-43bf-8ec1-912de903d1ea`, data source `0f808a5c-ddee-457c-8255-2975ce4c81c3`.
    One row per answer; no personal data. Formulas Bērns/Jaunietis/… feed the rollups above.
  - "Kāpēc mēs jautājam, kas tu esi?" — page `3d85c317-1a4a-814f-bb62-fd90587a5948` (must be published to web; `/kapec` redirects to it).
- **Env vars (Vercel only, never in repo):** `NOTION_TOKEN` (dedicated internal integration shared with the two DBs only),
  `NOTION_EVENTS_DB`, `NOTION_RESPONSES_DB`, `STORE=notion`.
- **Questions:** age band (līdz 14 · 15–17 · 18–29 · 30–64 · 65+; Bērni = first two, Jaunieši = 15–17 + 18–29, per the
  approved application which overlaps 15–17), groups (Invaliditāte, Imigranti un bēgļi, Neviens no šiem), Dzīvoju Latvijā (MK 44.p. ≥85 %).
  Alternative wording "Esmu ieceļojis/-usi…" is in config as `enabled: false`.
- **Editing texts:** edit `content/config.json` (GitHub web editor is enough) → push → Vercel rebuilds; a broken JSON fails the
  build, the live page stays. Never change option `id`/`notion` values.
- **Kiosk mode:** `?kiosk=1&e=EP-12` (link is in the Notion event row). **No-JS fallback:** plain form POST with a hand-typed code.
- **Offline:** client queues the answer in localStorage and re-sends on next load.
- **Local test:** `STORE=mock MOCK_EVENTS=2 node scripts/dev-server.js` → http://localhost:3000/apmeklejums; `npm run build` before.
- **Publicity:** ES emblem "Līdzfinansē Eiropas Savienība" + NAP 2027 (official SVG from Drive) + project Nr. in the footer of
  every screen and at the bottom of the A4 sheet. The A4 sheet does not replace the mandatory A3 poster/plāksne at Skolas 15.
- **Regenerate QR** (only if the URL changes): `pip install qrcode && python3 scripts/make-qr.py`.

## Ziemassvētki 2026 — `kanep.es/ziemassvetki` (built 2026-11-19; remove after the party)

Closed, invitation-only party page. Files: `src/ziemassvetki.html` (page, LV/EN, no placeholders), `api/zsv.js`, `lib/zsv.js`.
Look: a dark notice board with taped paper cards (pale blue invitation with the name written in by hand, yellow sticky note,
job cards you take). Handwriting font is Caveat Brush: plain Caveat puts the macron of "ī" over the next letter.

- **Data:** one Notion database "Ziemassvētki 2026 — viesu saraksts un RSVP" (`41d5c317-1a4a-8190-abcc-ee4fa25f60b2`) inside the
  PROGRAM event page `40e5c317-1a4a-8000-a1ab-dd85a6bff4e6`. One row = one person; the page writes RSVP, Dalība, Bāra maiņa,
  Priekšnesums, Slepenais vecītis, Vēlmes, Komentārs, Rādīt sarakstā, Atbildēts, Aizņemts. **No names or emails in this repo.**
- **Bar shifts, kitchen, stage = applications** (since 26.11.2026): no cap, one bar hour per person, the page shows how many
  applied per hour. Applications close at the end of 16.12 (`applyOpen` in lib/zsv.js; RSVP stays changeable, existing
  applications are kept, declining clears them); the team chooses on 16.12 (not disclosed). Planned 2 per hour (maybe 3).
- **Decision display:** the panel fills `Apstiprinātā bāra stunda`, `Apstiprināts virtuvei`, `Apstiprināts skatuvei` and ticks
  `Lēmums paziņots`. Only when applications are closed AND that box is ticked does the API send `me.decision`; the page then
  shows the confirmed parts and a thank-you line for parts applied for but not given. Before that the decision is not in any response.
- **Who gets in:** only rows with `Ielūgums` = Apstiprināts or Nosūtīts.
- **Links:** personal link `?k=<token>`; token = HMAC(`ZSV_SECRET`, Notion page id), never stored. Guests get theirs by email
  (written to the `Saite` column by the admin action). Team uses one shared link `?t=<ZSV_TEAM_CODE>`: pick your name once
  (`Aizņemts` gets ticked), after that the browser keeps the personal link and the page always shows it to team members
  (copy / share). Another device or cleared browser data loses it: untick `Aizņemts` and the person picks again, answers stay.
- **Secret Santa:** team rows with RSVP = Jā + `Slepenais vecītis`. The draw (9.12.2026 20:00) ticks `Vecīša izlozē` and seals
  each giver's recipient (AES-GCM, key from `ZSV_SECRET`) into their own row, column `Vecīša aploksne`. **A given name never
  changes** (Kaspars, 09.12): the page reads only the envelope; unticking or dropping out changes nobody's name. A drop-out keeps
  their envelope (the page asks them to send the gift with a colleague). After the draw, team members may still join until 20.12
  (`ZSV_LATE_UNTIL`): as soon as two or more wait, they get their own circle. A lone late joiner is paired by hand (`seal`).
  The hint (`Vēlmes vecītim`) stays editable; the Santa sees it live. Changing `ZSV_SECRET` breaks every link and every envelope — never rotate it.
- **Env (Vercel only):** `ZSV_NOTION_TOKEN` (own integration, read + update content, connected to the event page only),
  `ZSV_GUESTS_DB`, `ZSV_SECRET`, `ZSV_TEAM_CODE`, `ZSV_ADMIN_KEY`, `ZSV_PLUS_ONE` (none | guests | all; default all, decided 20.11.2026).
- **Admin** (POST `/api/zsv` with `{"admin": KEY, "action": …}`): `status` (counts), `links` (name → personal link),
  `savelinks` (writes guests' links into the `Saite` column, 15 rows per call — repeat until `remaining` is 0), `draw` (dry run; add `"confirm": true` to run it; safe to repeat if it stops half way), `pairs` (who gives to whom, optional `who` filter — for Kaspars when someone forgot), `seal` (`from`, `to`, `confirm`: one recipient by hand for someone without an envelope).
  `outbox` (guests with `Ielūgums` = Apstiprināts and an email: id, name, call, email, link; also fills `Saite`) and
  `sent` (`ids` → `Ielūgums` = Nosūtīts). Used by the Apps Script mailer in Kaspars's Gmail (Sheet "Ziemassvētki 2026
  ielūgumi", function `autoInvite`, every 10 min): Klaudija adds an approved guest with email in Notion, the mail goes out
  from kaspars@ and the row turns Nosūtīts.
- **Design review copy:** `python3 scripts/zsv-preview.py <out.html>` builds a self-contained version (made-up people, in-page stand-in
  for the API, view switcher) that is published as a claude.ai Artifact for comments:
  https://claude.ai/artifact/QRQ8gsP1myk3QSbq14RpQR — after changing `src/ziemassvetki.html`, rebuild and republish to that URL.
- **Local preview without Notion:** `npm run build && ZSV_STORE=mock PORT=3939 node scripts/dev-server.js` →
  `http://127.0.0.1:3939/zsv?t=komanda` (team picker); admin key `admin`.

### Izloze DCCC (22.12.2026) — `lib/lottery.js`, off until `ZSV_LOTTERY` is set

10 € = one number, every further 10 € = one more. Section "Izloze DCCC" on the invitation page, table view `?galds=<code>` for staff
(cash, numbers for a +1, whose number was drawn). `ZSV_LOTTERY=A`: EveryPay into the association's account, numbers appear after a
payment that EveryPay confirms. `ZSV_LOTTERY=B`: DCCC's link / bank details, then "Samaksāju X €" on the guest's word.

- **Notion tickets DB** (must sit under the party event page, so the ZSV integration reaches it): `Vārds` title, `Numurs` ID (unique_id),
  `Summa` number, `Veids` select, `Maksājums` text, `Viesis` relation to the guest list. One row = one number. Wrong entry: delete the row.
- **Guest list, B only:** date column `DCCC saite atvērta` = opened the link or copied the bank details.
- **Env:** `ZSV_LOTTERY`, `ZSV_TICKETS_DB`, `ZSV_DESK_CODE` (long), optional `ZSV_LOTTERY_UNTIL` (default 22.12. 20:25; the draw is at 20:30), `ZSV_LOTTERY_ONLY` (guest row IDs that see it during a test);
  B: `ZSV_DCCC_LINK`, `ZSV_DCCC_BANK` (lines separated by `|`); A: `EVERYPAY_API_USERNAME`, `EVERYPAY_API_SECRET`, optional `EVERYPAY_ACCOUNT`.
  A guest who closes the bank page before coming back still gets numbers: the payment reference is kept in the guest list column
  `DCCC maksājumi` and read back when they reopen their page, when the table view opens, or by admin action `lotsync`.
- **Email:** admin action `lotmail` = text (Notion "Ielūguma teksti", section 11) + everyone with RSVP yes; sent by `docs/zsv-dccc.gs`.
- **Try it:** `ZSV_STORE=mock ZSV_LOTTERY=B PORT=3939 node scripts/dev-server.js`, table view `/zsv?galds=galds`.
- **Review copy:** `python3 scripts/zsv-preview.py <out.html> izloze`. Link to the section in an email: personal link + `#izloze`.

## Ziedojumi — `api/everypay.js`, `api/sofa-report.js` (added 2026-12-17)

- `api/everypay.js`: EveryPay calls `https://kanep.es/api/everypay` after each donation attempt; the function reads the payment back
  from EveryPay and writes one row to the Notion database "🎁 Ziedojumi".
- `api/sofa-report.js`: daily cron (09:00 UTC, `crons` in vercel.json). The day after a Sofa Sessions evening it adds a row to the Notion
  page "Sofa Sessions ziedojumi" and posts the numbers in Slack #3-sofa-sessions. Stays silent until that page says
  "Automātiskā uzskaite: ieslēgta no …". The page's table and its "Saņemts no" line are read and edited by code: keep their form.
- Both answer 503 (the report 401) until their env vars are set. Setup and runbook: private repo `klkc-biedriba`,
  `projects/ziedojumi-online/README.md`.
- **Env (Vercel only):** `EVERYPAY_API_USERNAME`, `EVERYPAY_API_SECRET`, `DONATIONS_NOTION_TOKEN` (own integration, connected to
  🎁 Ziedojumi, PROGRAM and the report page), `SLACK_SOFA_WEBHOOK`, `CRON_SECRET`.
- **2027:** Swedbank replaces EveryPay with Swedbank Pay. Only `readPayment()` and the callback setting depend on EveryPay.

## Hosting

- **Platform:** Vercel (Hobby plan, free)
- **Vercel team:** kaspu-s-projects (personal account, kasparkondrat)
- **GitHub:** github.com/kanepes/kanep.es (public repo — must be public for Hobby plan auto-deploy)
- **Deploy:** `vercel --prod` from this directory

## DNS (GoDaddy)

Records for `kanep.es`:
- `CNAME www` → `19c961b56229a023.vercel-dns-017.com.`
- `A @` → `216.198.79.1`
- www.kanep.es redirects (308) to kanep.es (set in Vercel dashboard)

## Vercel Deploy

```bash
cd ~/Projects/kanep.es
vercel --prod
```

Build/install commands are empty (redirect-only project, no build needed).

## GitHub Org

- **Org:** github.com/kanepes (created 2026-06-05)
- **Owner:** kasparkondrat GitHub account
- **Repo visibility:** Public (required for Vercel Hobby auto-deploy from org repos). **Never commit drafts, internal docs or personal data here** — anything in src/ is readable on GitHub even if the page is "unlisted". Internal docs go to Drive (or private klkc-biedriba).
- Future KKC web projects should go here, not under kasparkondrat personal

## Sofa Sessions

Monthly vinyl listening series at KKC, curated by Jurijs Lapančuks. Free admission.

- **LV page**: `kanepes.lv/notikumi/sofa-sessions/` (WP post ID 2384) — canonical/reference text; EN is a faithful translation of LV (curator credit intentionally dropped from EN to match LV — not a bug if you notice the asymmetry)
- **EN page**: `kanepes.lv/notikumi/sofa-sessions-en/` (WP post ID 2386)
- **Short link**: `kanep.es/sofasessions`
- **YouTube channel**: `youtube.com/@SofaSessions_KKC` — livestreamed also via `mixcloud.com/live/SofaSessions_KKC`
- **Donate button**: styled `#ec7136` (KKC brand orange) background, white text, `'BravoRG'` font (site's display face, same look as `.bookingButton` / "DOD MAN VĒL"), uppercase, no `<strong>` needed — BravoRG reads bold on its own.
  - Links **directly** to EveryPay LinkPay (`https://swedbank.every-pay.eu/lp/eixidnui8j`), bypassing `/atbalsti/` (changed 2026-08-05).
  - **Routing decision**: QR codes printed for the venue point to `/atbalsti/` (full donation menu, all causes). Social posts / `kanep.es/sofasessions` point to the event page itself, whose button skips straight to payment — no extra step, since the event page is already one hop.
- **Video section** (added 2026-08-10): grid of the 6 most recent *distinct-date* episodes (plain `<iframe>` embeds, no JS/API key), replacing the old single-video-with-hidden-playlist embed. Video IDs pulled from the channel's public uploads-playlist RSS (`youtube.com/feeds/videos.xml?playlist_id=UUiolqTKFNqaLsTiqg8Xz8Fw`, no auth needed). Below the grid, a link out to the full channel for the complete archive. Script-based gallery widgets (Elfsight, Smash Balloon) were considered and rejected — see "Editing notikumi content" note below.

## Atbalsti (Donation page)

Donation landing page with two causes: "Biedrībai kopumā" and "Sofa Sessions".

- **URL**: `kanepes.lv/atbalsti/` (WP page ID 2387)
- **Short link**: `kanep.es/donations` → `kanepes.lv/atbalsti/` (LIVE 2026-07-09)
- **Subdomain**: `atbalsti.kanep.es` → `kanepes.lv/atbalsti/`
  - Vercel: domain added, `has`-matcher redirect in vercel.json
  - GoDaddy: needs A record `atbalsti` → `76.76.21.21` (TODO if not done)
- **EveryPay buttons**: LIVE (production credentials active 2026-07-09)
  - Cause 01 (Biedrībai kopumā): `https://swedbank.every-pay.eu/lp/sekfpgc2sf`
  - Cause 02 (Sofa Sessions): `https://swedbank.every-pay.eu/lp/eixidnui8j`
- **Reg. Nr.**: 40008229307

### Polylang translation linking (manual step)
After EN Sofa Sessions post was created (ID 2386), link it to LV ID 2384 via:
WP Admin → Notikumi → sofa-sessions-en → Polylang Language box → set English → link to ID 2384

## Vasaras Koncerti 2026

Landing page at kanepes.lv/lv/notikumi/vasaras-koncerti-26/ (WordPress page).
Lolo widget injected via WordPress theme index.php (see kanepes.lv server section).

### Concerts & lolo.id links

| # | Date | Time | Artist | lolo.id |
|---|------|------|--------|---------|
| 1 | Sat Jun 20 | 20:00 | Nielslens Lielsliens un Vija Moore | https://lolo.id/events/sp-591c08cf-dfe3-468c-948f-32e34250b8d8/ |
| 2 | Thu Jul 2  | 20:00 | Saule Saule | https://lolo.id/events/623c8daf-b731-496a-afdc-9ce838d9b977/ |
| 3 | Fri Jul 10 | 20:00 | Nova Koma | https://lolo.id/events/6466b181-00da-4df4-90de-6c0754124b17/ |
| 4 | Fri Jul 17 | 20:00 | Evija Vēbere + Ivars Arutyunyan | https://lolo.id/events/5ce734ee-40e2-4a35-b8c3-a0dbf191cd63/ |
| 5 | Thu Aug 6  | 19:00 | Advanced Blue + Edgars Rubenis | https://lolo.id/events/bb6a1039-e589-43fb-96c4-d83f5fba9df5/ |
| 6 | Fri Aug 14 | 20:00 | Zvīņas | https://lolo.id/events/f10f29b5-9d35-4a07-bf20-40ab1cc2002e/ |
| 7 | Fri Aug 21 | 20:00 | Bel Tempo | https://lolo.id/events/ed92dd86-a7ee-4692-9e29-12d20452374f/ |
| 8 | Fri Sep 4  | 20:00 | Domenique Dumont | https://lolo.id/events/10e70aa2-76c3-49b4-8ac4-0ec46163f743/ |

Abonements (Pilnais + Pusīte): https://lolo.id/events/2e5c50c7-1abe-4ccb-a721-ede0db6c2b0e/

### Pricing

- Pirmās €10 / Otrās €15 / Trešās €20
- Bērni līdz 12 g.v. — bezmaksas
- 20% atlaide: jaunieši 13–25, studenti, seniori 65+, invalīdi (pavadonis bezmaksas), imigranti
- Abonements "Pilnais" (visi 8): €60 | "Pusīte" (jebkuri 4 no 8): €30
- Spēkā no 20.06.2026

## Klara (Anonymous Safer-Space Reporting)

Anonymous report form for KKC's Klara safer-space protocol. Open to staff and audience — abuse, mistreatment, power abuse, anything else. No login required, no identifying fields required.

- **Short link**: `kanep.es/klara` → `https://kanepes.notion.site/39a5c3171a4a8085b9e5d0a5f84a388e` (LIVE 2026-07-10)
- **Reports land in**: "Klara Reports" Notion teamspace (workspace `kanepes`) — `https://app.notion.com/p/kanepes/Klara-Reports-39a5c3171a4a80fdbcbcdc739b7a32e5`
- **Reviewers**: Jurga (external contact, training co-facilitator) + Kaspars. More to be added by nomination.
- **Why routed through kanep.es**: printed signage/QR stays valid even if the backend form changes later.
- **Project folder**: `~/Projects/klara/` — QR code assets (`klara-qr.png`/`.svg`), policy draft (`klara-report-policy.md`), Jurga onboarding doc (`klara-jurga-onboarding.md`).

## kanepes.lv Server (DO Droplet kkc2021)

**SSH access:** `ssh -i ~/.ssh/kanepes_do root@207.154.242.105`
Key: `~/.ssh/kanepes_do` (ed25519, added 2026-06-05)

**Stack:** Docker on Ubuntu 20.04, Frankfurt (FRA1)

**Containers:**
| Name | Image | Port | Purpose |
|------|-------|------|---------|
| kkc2021 | wordpress | 2021→80 | Main kanepes.lv WordPress |
| kkcold | wordpress | 2016→80 | Old site (legacy) |
| traefik | traefik:latest | 80, 443 | Reverse proxy + SSL |
| kkc2021db | mysql:5.7 | 3306 | Database |
| kkc_phpmyadmin_1 | phpmyadmin | 8081 | DB admin UI |

**Key paths on server:**
- WordPress root: `/var/www/html/` (inside kkc2021 container)
- Theme: `/var/www/html/wp-content/themes/kkc2020react/`
- Theme template: `index.php` (React SPA shell — all routing is client-side React)
- Traefik config: `/var/www/traefik/docker-compose.yml`
- Traefik SSL certs: `/var/www/traefik/letsencrypt/acme.json`
- Docker compose (main): `/var/www/kkc/docker-compose.yml`

**Disk:** 25GB SSD — was 99.9% full 2026-06-05. Fixed by truncating Docker logs.
**Docker log cap:** TODO — add `/etc/docker/daemon.json` with max-size:50m, max-file:3

### WordPress Theme Architecture

The theme (`kkc2020react`) is a React SPA — `index.php` outputs only a shell HTML with `<div id="root">` and React bundles. React fetches all content via GraphQL (WPGraphQL plugin). WordPress `wp_footer` hooks do NOT work for injecting content.

To inject scripts/HTML on specific pages: modify `index.php` directly using PHP `$_SERVER['REQUEST_URI']` check.

### Editing `notikumi` (event) post content

Even though the frontend is a React SPA, each `notikumi` post's body is plain HTML in `post_content`, editable via the standard WP REST API — no need to touch the theme or rebuild anything:

```bash
# Read raw (unrendered) content — needs Application Password auth, edit context
curl -s -u "USERNAME:APP_PASSWORD" "https://kanepes.lv/wp-json/wp/v2/notikumi/{id}?context=edit"

# Write back (send the FULL content field, not a diff)
curl -s -X POST -u "USERNAME:APP_PASSWORD" -H "Content-Type: application/json; charset=utf-8" \
  --data-binary @payload.json "https://kanepes.lv/wp-json/wp/v2/notikumi/{id}"
```

- **Auth**: WP Application Password for user `kaspars.kondratjuks` (wp-admin → Users → profile → Application Passwords). The secret is shown only once at creation — if lost, revoke and create a new one, don't hunt for it in files.
- **Gotcha — quoting**: the button/link markup uses `style="..."` (double-quoted attribute). Any value that itself needs quotes (e.g. `font-family: "BravoRG"`) MUST use single quotes (`font-family: 'BravoRG'`) — double quotes prematurely close the `style` attribute and silently drop everything after them. This bit us once (2026-08-06): font-family/uppercase/font-size vanished from a button, and WP's editor sanitizer stripped the broken remainder on next manual save.
- **Gotcha — link color override**: `.single-content-text .telpasDescrWrap a{color:#ec7136!important}` forces link text to brand-orange inside content areas. If a link needs a different (e.g. white) text color, add `!important` to the inline `color` declaration — inline `!important` wins over the class's `!important` because inline specificity is higher.
- **Why not a no-code widget**: script-tag-based embeds (Elfsight, Smash Balloon, etc.) don't execute when pasted into `post_content`, because React renders it via `dangerouslySetInnerHTML`-style injection and browsers don't run `<script>` tags inserted that way. `<iframe>` tags work fine (no script execution needed). Anything that genuinely needs its own JS to run must go through the `index.php` injection method above (like the lolo widget), not through post content.

### Lolo Widget (Vasaras Koncerti page)

Injected directly into `index.php` before `</body>` with URL check for `vasaras-koncerti`:
- Adds `<div id="lolo-widget">` + lolo script + white-card CSS
- Backup at `index.php.bak`
- LOLO_COMPANY_ID: 4052

To update widget or styling:
```bash
ssh -i ~/.ssh/kanepes_do root@207.154.242.105
docker exec -it kkc2021 bash
vi /var/www/html/wp-content/themes/kkc2020react/index.php
# Rollback: cp index.php.bak index.php
```

### Common Server Commands

```bash
# SSH in
ssh -i ~/.ssh/kanepes_do root@207.154.242.105

# Check disk
docker exec kkc2021 df -h /

# Clear Docker logs (if disk full)
truncate -s 0 /var/lib/docker/containers/*/*-json.log

# Restart reverse proxy
cd /var/www/traefik && docker-compose restart

# Fix SSL (if cert corrupted after disk full)
cd /var/www/traefik && docker-compose down && rm letsencrypt/acme.json && touch letsencrypt/acme.json && chmod 600 letsencrypt/acme.json && docker-compose up -d

# Exec into WordPress container
docker exec -it kkc2021 bash
```
