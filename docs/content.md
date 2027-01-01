# Writing content

Everything a visitor reads is a JSON file. Edit it in the [browser editor](editor.md) or by hand; the build checks every file and names the one that is wrong.

## Where things live

```
src/
  content/
    shops/    one JSON file per shop, e.g. papier-peint.json
    guides/   one JSON file per city, e.g. paris.json
    edits/    one JSON file per article
  content.config.ts   the rules each content file must follow
  data/site.json      site name, tagline, logo, menu, footer        (Site settings in /admin/)
  data/home.json      home page sections                            (Pages → Home page)
  data/about.json     about page sections and recent updates        (Pages → About page)
  data/taxonomy.json  categories and features                       (Site settings)
  data/labels.json    titles and small texts on other pages         (Site settings → Page labels)
  lib/settings.ts     reads the files above and fills in safe defaults
  lib/content.ts      loads shops, guides and articles; skips hidden or missing ones; decides which cities are listed
  lib/og*.ts          share images (Open Graph)
  assets/images/      photos (the editor uploads to assets/images/uploads/)
  pages/              one file per page type; [city]/[shop].astro is the shop page
  components/         cards, photo frames, hours table, breadcrumbs, map
  scripts/            browser code: live hours, saved list, filters, search, plan the day
  styles/global.css   the whole design system (12-column grid, type, components)
public/admin/  the browser editor: field settings (config.yml), its look (studio.css, preview.css),
                     the sharing panel (share.js) and photo uploads (uploads.js, vendor/ MozJPEG)
public/_headers      cache and security headers for Cloudflare Pages
functions/api/       GitHub sign-in for the editor and its second step, and reading Instagram posts (runs on Cloudflare Pages)
functions/_lib/2fa/  passkey, authenticator-app and backup-code checks used by functions/api/2fa/
tests/               npm test: the second sign-in step and reading Instagram posts
```

## Everyday editing

**Add a shop:** copy an existing file in `src/content/shops/`, rename it (the file name becomes the web address, e.g. `new-shop.json` → `/paris/new-shop/`) and edit the fields. `city` must match a guide file name (`paris`, `berlin` …). If a field is wrong, the build stops and names the file and field.

**Opening hours:** each day is `"10:00-19:30"`, or `null` for closed. A lunch closure is two ranges: `"10:00-13:00,14:00-19:00"`; the live status, Plan the day and the hours table all follow it. When hours can't be confirmed, set `"hoursUnknown": true` (it's also assumed when all seven days are empty): the page then says "Hours not confirmed, check before visiting", and the shop is left out of open-now counts and Plan the day. `hoursNote` is an optional short line under the table ("Open Thu–Sat only", "Expect a queue").

**Brand stores:** `storeType` is `independent` (the default), `brandStore` (the brand's own shop) or `department`. Brand stores get a "Brand store" badge, a Type filter on Addresses, and are folded into one "Brand stores in {City}" group at the end of the city guide.

**Shop texts:** `lede` is the one-line summary at the top of the shop page, `description` is a few plain sentences shown under it (and used as the search-engine description), and `why` fills the "Why it's here" note.

**City texts:** `intro` is the paragraph at the top of a guide; `short` is the one line shown on guide cards and used as the guide's search-engine description. Set `"published": false` to hold a city (and its shops) back entirely.

**Small cities:** a city with fewer addresses than `minAddressesToPublish` in `src/data/site.json` (Site settings → "Addresses needed to list a city", default 5) still gets its page, so direct links work, but it's marked "First addresses, more coming", kept off the home page, the Guides page, search suggestions and the sitemap, and hidden from search engines (`noindex`). Tick "Publish anyway" (`forcePublish`) on a city guide to list it regardless.

**Add photos:** paste Instagram links in the editor (see "Shop photos from Instagram"). In the file they are a list, cover first: `"photos": [{ "image": "/images/uploads/papier-peint-ig-c4kmyxcllvz-k3f9.jpg", "post": "https://www.instagram.com/p/C4kmYXCLLvz/", "username": "papierpeint", "date": "2024-03-16" }]` (the path leaves out `src/assets`; `credit` can replace the Instagram details for a photo of your own). The build resizes every photo and serves AVIF, with WebP for browsers that can't read AVIF (no JPEG copies: every browser in use reads WebP). A shop with fewer than two photos shows placeholders, so you can add photos gradually.

**Share images:** every shop, city guide, article and the home page gets its own 1200×630 preview image for links shared on social media and in chat apps, made during the build (`src/pages/og/`, drawn in `src/lib/og-render.ts`). It uses the cover photo when there is one (the first photo for shops), with the name, "City — Neighbourhood" and the wordmark on top; without a photo it's the same layout on black. Other pages use `/og/default.jpg`.

**Credit a photo:** every photo has a credit field next to it (`credit` on a shop photo without Instagram details; `coverCredit` on guides and articles; `photoCredit` on Bring home items; `credit` on image sections). Fill in the photographer's name and it appears as a small frosted badge in the photo's bottom-right corner. On small cards the badge folds into a camera icon that opens on hover, and it's hidden on tiny thumbnails.

**Add a city:** add a file to `src/content/guides/` and at least one shop with that `city`.

**Change the featured guide or the chosen shops on the home page:** Pages → Home page in `/admin/`.

**Record a check:** set `"lastVerified": "September 2026"` on a shop and it appears under the opening hours.

