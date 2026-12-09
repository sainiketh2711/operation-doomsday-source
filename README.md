# OPERATION DOOMSDAY — THE MULTIVERSE SHOWDOWN

A cinematic, responsive event website with the supplied Doom teaser, motion effects, character-art slots, team-entry form, and a private organiser control room backed by Cloudflare Workers + D1.

## Confirmed team and payment rules built into this version

- Each team has **3–4 members**.
- The team leader must also appear in the member list.
- **Exactly two** members are nominated as payers; any two members can be chosen.
- Each nominated payer pays **₹25**, so the total is **₹50 per team**, whether the team has 3 or 4 members.
- The website's team form records team details and the two nominated payers. It does **not** collect payment and does **not** replace RUAS registration.
- Every member must separately complete the official RUAS registration: <https://ruasportal.msruas.ac.in/asd_EventPublicUserMaster.htm?eventID=233>.
- Before the event, the organiser uploads the official payment list as CSV, reviews exact-name matches, and manually verifies the two payments per team.
- A team is marked **CONFIRMED** only when it has 3–4 members and both nominated payments are verified.

## 1. Preview locally

Open `index.html`, or run a static server from this folder:

```bash
python -m http.server 5500
```

Visit `http://localhost:5500`. The cinematic page and animations can be previewed locally. The team form needs the deployed Worker and D1 database before it can save real entries.

## 2. Create the Cloudflare D1 database

1. Open Cloudflare Dashboard → **Workers & Pages → D1 SQL Database**.
2. Use your existing database named `operation-doomsday-db`; do not create a duplicate if it already exists.
3. For a fresh database only, run the complete contents of `worker/schema.sql`.
4. Copy the existing database ID into `worker/wrangler.toml`.

**If your database predates the two-payer fields:** run `worker/migrate-v2.sql` once. Since the current live site already uses the two-payer verification workflow, the required upgrade for this version is `worker/migrate-v3.sql` (tracking-code hash column). Run each migration only if its columns are not already present; never rerun an `ALTER TABLE` migration.

## 3. Configure and deploy the Worker

1. Open `worker/wrangler.toml` and replace `PASTE_YOUR_D1_DATABASE_ID_HERE` with your D1 database ID.
2. Deploy the public site first so you know its exact `pages.dev` URL.
3. `worker/wrangler.toml` is configured for the existing D1 database name and current Pages origin `https://operation-doomsday.pages.dev`. If the Pages domain changes, update `ALLOWED_ORIGIN` to the exact origin. Before deploying with Wrangler, replace the D1 database ID placeholder with the ID of the existing database and ensure the configured database name matches that same database; do not accidentally create or bind a second database.
4. In PowerShell, open the `worker` folder and run:

```powershell
npm install -g wrangler
wrangler login
wrangler deploy
wrangler secret put ADMIN_TOKEN
```

When prompted for `ADMIN_TOKEN`, enter a long random password. Keep it private. Never place it in `config.js`, GitHub, or any public file.

## 4. Connect the website to the Worker

The root `config.js` is prefilled with the currently used Worker URL. If your Worker URL changes, update it here:

```js
window.EVENT_CONFIG = {
  apiBaseUrl: 'https://operation-doomsday-registration.indlasainikethreddy08.workers.dev',
  eventName: 'OPERATION DOOMSDAY — THE MULTIVERSE SHOWDOWN'
};
```

Redeploy the Pages site after changing `config.js`.

## 5. How participants register

1. A team leader opens the event website and submits one team entry: team name, college, leader/contact details, all 3–4 member names, and exactly two nominated ₹25 payers.
2. The team form saves a reference such as `OD-XXXXXXXX` and a separate private 18-character tracking code. Save both immediately; the private code is shown only once. The team reference alone cannot reveal status.
3. **Every member** completes their own individual RUAS registration and follows the university's official payment process. The nominated two pay ₹25 each.
4. The team should keep its generated team reference. The organisers can use the reference to find the entry in the dashboard. Participants can use the reference plus private tracking code in the public Team Status checker to see the team name and each nominated payer’s pending/verified state.

The website cannot read RUAS's private registration/payment records automatically. The organiser must obtain the official payment list from the university before the event and upload that list in CSV format.

## 6. Participant status checker
After submitting the team entry, save both the team reference and the private tracking code. Open the **Track Your Status** section and enter both values. The checker displays the team name, overall pending/confirmed state, and the two nominated payers’ verification states. It does not display email addresses, phone numbers, or the full member list. Existing entries created before tracking codes were added cannot use the new checker; teams must submit a fresh entry if organisers want them to have a tracking code.

## 7. Use the private Control Room

Open `https://YOUR-PAGES-DOMAIN/admin.html`.

1. Enter the Worker URL and the private `ADMIN_TOKEN`.
2. Update the event date, venue and team-entry status (open / paused / closed). Save changes; the public website refreshes these details approximately every 30 seconds.
3. Use **Refresh Teams** to load team entries and dashboard counts.
4. Export the university's official payment list to **CSV** from Excel. Upload that CSV under **Official Payment List** and click **Match Names**.
5. The dashboard suggests exact-name matches against the two nominated payers. These are only suggestions, not proof. Check each against the official payment record and click **Verify Payment**.
6. If a name does not match automatically, find that team in the Team Register and click **Verify** beside the correct payer after checking the official list.
7. A team becomes **CONFIRMED** when both nominated members are verified. Otherwise it remains pending.

The CSV matcher scans cell values for exact names (case-insensitive, whitespace-normalised). It does not use fuzzy matching. If two participants have the same name, or the CSV has ambiguous entries, manually check the official record before verifying. Do not treat an automatic suggestion as confirmation.

## 8. Publish the public website

Use Cloudflare Pages with a GitHub repository or Direct Upload. Framework preset: **None**; build command: empty; output directory: `/` (or `.` if requested). Upload the contents of this folder, not the parent folder.

## 9. Character artwork

Follow `ASSET-GUIDE.md`. Expected filenames:

- `assets/characters/doctor-doom.png`
- `assets/characters/avengers.png`
- `assets/characters/fantastic-four.png`
- `assets/characters/spider-man.png`
- `assets/characters/hulk.png`
- `assets/characters/loki.png`
- `assets/characters/wanda.png`

The supplied ZIP includes the Doom teaser video and poster. Character image slots are placeholders until you add approved/licensed artwork. Edit the intro text, accent/background colours, duration, glitch intensity and skip label in `config.js` under `DOOMSDAY_INTRO`; edit scroll reveal distance, stagger and character float speed under `DOOMSDAY_MOTION`.

## Included files

- `index.html`, `styles.css`, `script.js` — cinematic public site and team entry form
- `config.js` — public Worker URL configuration (no secrets)
- `live-event.js` — live event date, venue and registration-state refresh
- `admin.html` — private organiser control room, CSV payment-list matcher and manual verification
- `worker/index.js` — API, team validation, event settings and payment verification
- `worker/schema.sql` — fresh D1 database schema
- `worker/migrate-v2.sql` — one-time migration for an older database created from the previous ZIP
- `worker/migrate-v3.sql` — one-time migration adding secure participant tracking-code hashes to an existing D1 database
- `assets/video/` — Doom teaser video and poster
- `assets/characters/` — Doctor Doom, Avengers, Fantastic Four, Spider-Man, Hulk, Loki and Scarlet Witch art slots

## Important limitations and safety

- The university's RUAS portal is external. This website does not create RUAS registrations, accept ₹25 payments, or access the university's private payment database.
- The official payment list must be supplied by the university and uploaded by an organiser. The dashboard never claims payment based solely on a participant's statement.
- The dashboard's management endpoints require the private `ADMIN_TOKEN`. Use HTTPS and keep the token secret.
- This is a fan-style event experience and is not affiliated with or endorsed by Marvel, Disney or their subsidiaries. The organisers are responsible for permissions and rights for third-party imagery, video, logos and music.

## Upgrade an already deployed database
Before deploying the updated Worker to an existing database, run `worker/migrate-v3.sql` once in the D1 Console. Do not run it on a fresh database created using the updated `worker/schema.sql`. Existing registrations created before this upgrade have no tracking-code hash and therefore cannot be looked up with the public checker; new registrations will receive tracking codes.


## Cinematic media included in this build
The supplied clips and GIFs are included locally (no external hotlinks):
- `assets/video/ticket-loading.mp4` — original ticket-booking screen recording retained as a reference asset; it is NOT played as the intro. The intro is a custom-designed ticket/booking interface over the Doom cinematic background.
- `assets/video/doom-atmosphere.mp4` — Doom atmosphere in the Mission section
- `assets/video/multiverse-energy.mp4` — multiverse energy in The Universe section
- `assets/video/deadpool-hulk-action.mp4` — action atmosphere in The Rounds section
- `assets/characters/deadpool-car.gif`, `wanda-chaos-magic.mp4`, `spider-man-swing.mp4` — animated character atmosphere integrated into their sections; there is no repeating Spider-Man slideshow overlay.

The remaining sections use their own CSS-built animated energy, portal, lightning and ember effects so every section has a distinct atmosphere. Main hero character artwork remains intentionally blank for the organiser to add later. Add the approved image files listed in `ASSET-GUIDE.md`; do not rename the expected files unless you also update the matching `src` in `index.html`.

### Editing the intro and animation motion
Edit `DOOMSDAY_INTRO` and `DOOMSDAY_MOTION` in `config.js` to adjust intro title, subtitle, status text, duration, colours, glitch strength, reveal distance, character float speed, stagger, and each character atmosphere’s position and size. The intro has a visible skip button and respects the visitor's reduced-motion preference.


## Character GIF background placement
The three supplied original GIFs are each used exactly once as a full-bleed animated background: Wanda in Mission, Spider-Man in Rounds, and Deadpool in Universe. They are not repeated as small stickers or duplicated in FAQ. The converted MP4 copies of the Wanda and Spider-Man GIFs have been removed; the original GIFs remain in `assets/characters/`.
