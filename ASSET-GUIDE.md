# VISUAL ASSET GUIDE — OPERATION DOOMSDAY

The site already contains the motion design, green energy palette, character frames and responsive layouts. The character artwork slots are intentionally blank until you add approved image files.

## Exact filenames and locations

Put transparent PNG or WebP character renders in `assets/characters/` using these exact filenames:

- `doctor-doom.png` — Doctor Doom, preferably full-body, transparent background.
- `avengers.png` — Avengers team group render, transparent background.
- `fantastic-four.png` — Fantastic Four team render, transparent background.
- `spider-man.png` — Spider-Man render, transparent background.
- `hulk.png` — Hulk render, transparent background.
- `loki.png` — Loki render, transparent background.
- `wanda.png` — Scarlet Witch render, transparent background.

The page automatically displays each image over the designed frame. If a file is missing, the designed placeholder remains visible.

## Video

Your uploaded sample has been included as `assets/video/doom-teaser.mp4`, and a still frame is used as the poster. Replace it only if you have a higher-quality / correctly licensed teaser. Keep the filename the same, or update the `<video>` source in `index.html`.

## Where to look for Marvel visuals

Marvel characters and logos are copyrighted/trademarked. For a public event website, use official promotional material only where the rights/terms permit your intended use, or artwork for which your club has permission. Good starting points:

- Marvel official site: https://www.marvel.com/ — official character references and promotional material.
- Disney+ Press Marvel gallery: https://press.disneyplus.com/marvel/marvel-universe — official press images; check the terms attached to each asset.
- Disney / Marvel Avengers: Doomsday image gallery: https://movies.disney.com/avengers-doomsday — official first-look images for reference; do not assume web/marketing reuse is permitted.
- Disney Studios Licensing: https://www.disneystudiolicensing.com/ — explains how to request permission for Disney/Marvel IP. The site lists `permissions@marvel.com` for Marvel IP permissions and Marvel Studios film material licensing enquiries.
- Wikimedia Commons: https://commons.wikimedia.org/ — check the individual file's licence and attribution requirements; not every Marvel image is reusable.
- For non-character cinematic backgrounds, search Pexels: https://www.pexels.com/ and Pixabay: https://pixabay.com/ for `dark green smoke`, `green energy`, `cinematic portal`, `embers`, `storm clouds`, `abstract sci-fi tunnel`.

Search phrases for image discovery (verify rights before use): `Doctor Doom transparent PNG full body`, `Avengers team transparent PNG`, `Fantastic Four team transparent PNG`, `Marvel multiverse portal background`, `green energy lightning overlay`, `cinematic green smoke background`.

Avoid downloading random images from Google Images and assuming they are free to use. Official press galleries are not blanket licences for event websites; confirm the exact usage rights first. Do not use Marvel logos as the AI Club's own logo or imply official Marvel/Disney sponsorship.

## Image preparation

- Prefer transparent PNG/WebP, ideally 1200–2000 px tall for character cut-outs.
- Keep the character centred with feet/body inside the canvas; avoid white backgrounds.
- Name files exactly as listed above and copy them into `assets/characters/`.
- The image slots use `object-fit: contain`, so transparent edges are preserved.

## Motion and intro editing
The page shows designed placeholders until each image is added. Character entrances and floating motion are controlled in `config.js` under `DOOMSDAY_MOTION`. The intro text, colours, duration, intensity and skip label are controlled under `DOOMSDAY_INTRO`.


## Included animated media
The build now includes the organiser-supplied cinematic clips and animated character GIFs under `assets/video/` and `assets/characters/`. These are referenced locally by `index.html` and do not require external hosting. The character art placeholders for Doctor Doom, Avengers, Fantastic Four, Spider-Man, Hulk, Loki and Wanda remain available. The organiser can add the hero images later using the exact filenames in this guide.

Character positions and sizes can be adjusted in `config.js` under `DOOMSDAY_MOTION.characters` (top/right/bottom/left/width/height). `guestFloatSeconds` controls the floating cycle.

## Supplied cinematic footage and character animations

The supplied four MP4 clips are used as follows:
- `assets/video/ticket-loading.mp4` — the original movie-ticket screen recording kept as a visual reference; the intro is a newly designed ticket-booking interface and does not replay this recording.
- `assets/video/doom-atmosphere.mp4` — Doctor Doom cinematic background across Mission, Registration and Final CTA.
- `assets/video/multiverse-energy.mp4` — multiverse character background across Universe and FAQ.
- `assets/video/deadpool-hulk-action.mp4` — action background across Rounds, Team Status and Contact.

The three supplied GIFs are retained as the actual character assets:
- `assets/characters/deadpool-car.gif`
- `assets/characters/wanda-chaos-magic.gif`
- `assets/characters/spider-man-swing.gif`

Browser-friendly MP4 encodes of the Wanda and Spider-Man GIFs are also included for section atmosphere. The repeating Spider-Man page-swing/slideshow overlay has been removed. Spider-Man artwork remains available as a section visual.

The video backgrounds were re-encoded to H.264 for broad browser support. The three landscape screen-recording clips were cropped to remove visible website/player chrome around the artwork, then scaled to 1920×1080 with light denoising and sharpening. The portrait ticket-booking recording is retained as a reference asset. The custom intro uses the Doom atmosphere video behind a newly designed animated admission-ticket interface.


## Character GIF background placement
The three supplied original GIFs are each used exactly once as a full-bleed animated background: Wanda in Mission, Spider-Man in Rounds, and Deadpool in Universe. They are not repeated as small stickers or duplicated in FAQ. The converted MP4 copies of the Wanda and Spider-Man GIFs have been removed; the original GIFs remain in `assets/characters/`.
