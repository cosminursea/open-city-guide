# The browser editor

[Decap CMS](https://decapcms.org), at `/admin/`. You sign in with GitHub and a second step; every Publish is a commit, and Cloudflare Pages rebuilds the site. Set it up once with the steps under [One-time setup](#one-time-setup-about-10-minutes-all-in-the-browser).

## What you can edit

- **Shops, City guides, Articles:** create, edit, delete, or untick "Show on the site" to hide something without deleting it. Hiding or deleting a city also hides its shops, and articles or home sections that mention a hidden shop simply skip it.
- **A shop's web address:** a shop lives at `/city/file-name/` until you fill in **Web address** (e.g. `corner-books` gives `/paris/corner-books/`). Lowercase letters, numbers and hyphens only. On save the editor checks that no other shop in the city already has that address, and adds the old one to **Old web addresses**; the build turns each old address into a permanent (301) redirect to the new one (`dist/_redirects`, generated in `astro.config.mjs`), so shared links and search results keep working. The file name stays the shop's id, so saved lists, articles and city routes are unaffected.
- **Pages → Home page / About page:** both pages are a list of sections. Add, remove, edit and drag sections into any order. Home sections: search box, featured guide, how it works (five cards with drawings of the site), city guides, chosen shops, bring home, articles, panels (text or newsletter), free text, image. City guides, chosen shops, articles and how it works show as rows that slide sideways (swipe on phones, arrow buttons on desktop). About sections: title and introduction, numbered steps, text columns, forms, free text, image, plus the recent-updates list.
- **Site settings → Name, logo, menu and footer:** site name, tagline (and whether to show it), logo (name only, logo only, or both; upload a white version for dark pages and optionally a black one for light pages, shown fixed top right), tab icon, the big menu top left, and the footer columns.
- **Site settings → Categories and features:** add or rename categories and "Good to know" features, with an icon for each.
- **Site settings → Page labels:** titles and small texts on the guide, shop, addresses, saved, thank-you and not-found pages.
- **Share images:** Home, About and Site settings each have a Share image, the picture shown when a link is shared in WhatsApp, iMessage, LinkedIn and so on. Leave it empty for the automatic card (name, a line of text and the cover photo, drawn at build time). The Site settings one is used by pages without their own, such as Guides and Addresses.

## One-time setup (about 10 minutes, all in the browser)

**The quick way is `npm run cloudflare`**, in [Putting it online](deploy.md). It does everything below except registering the GitHub app. These are the same steps by hand.

Signing in with GitHub needs a small piece of code that holds the GitHub app's secret. It runs on Cloudflare as part of the site (the `functions/api/` folder), so there is nothing extra to deploy.

1. **Check the repo name.** In `public/admin/config.yml`, `repo:` must be your repository (`your-name/your-guide`), and `base_url:` must be the address you'll use the editor on (`https://<project>.pages.dev` for now).
2. **Create (or update) the GitHub OAuth app.** GitHub → your profile picture → Settings → Developer settings → OAuth Apps → New OAuth App (or open the existing one).
   - Application name: `my.guide editor`
   - Homepage URL: `https://<project>.pages.dev`
   - Authorization callback URL: `https://<project>.pages.dev/api/callback`

   Save, copy the **Client ID**, then click **Generate a new client secret** and copy it straight away (GitHub shows it only once).
3. **Give the keys to Cloudflare.** Cloudflare dashboard → Workers & Pages → your project → Settings → Variables and Secrets → Add, for the **Production** environment:
   - `GITHUB_CLIENT_ID`: type Text, value the Client ID
   - `GITHUB_CLIENT_SECRET`: type **Secret**, value the client secret
   - `GITHUB_REPO`: type Text, your repository, e.g. `your-name/your-guide`

   Save.
4. **Redeploy.** Cloudflare only picks up new variables on the next deployment: Deployments → the latest production deployment → ⋯ → Retry deployment (or push any change to `main`).
5. **Sign in.** Visit `https://<project>.pages.dev/admin/` and click "Sign in with GitHub".

If the popup says "Sign-in failed", read the message: "redirect_uri is not associated with this application" means the callback URL in step 2 doesn't match exactly; "is not set in the Pages project" means step 3 or 4 was missed. If the popup stays open and nothing happens, `base_url` in `config.yml` doesn't match the address you opened the editor on.

**When `my.guide` is live:** change `base_url:` in `config.yml` to `https://my.guide`, and change the GitHub app's Homepage URL and callback URL to `https://my.guide` and `https://my.guide/api/callback`. The editor then only signs in on the custom domain.

To change the secret later, edit `GITHUB_CLIENT_SECRET` in the same Cloudflare settings page and redeploy.

## Two-step sign-in (passkey or authenticator app)

The project has no passwords of its own. GitHub says who you are, then a passkey or code proves it. Add a passkey to your GitHub account too, and the whole sign-in is password-free. Visitors never need an account.

After "Sign in with GitHub", the editor asks for a second step before it opens: a **passkey** (Face ID, Touch ID, Windows Hello, a phone or a security key) or a 6-digit code from an **authenticator app** (Google Authenticator, 1Password, Authy…). Each person chooses which. The check happens on the server: the GitHub token the editor needs is held back in Cloudflare until the second step passes, so nothing in the browser can skip it. Only GitHub accounts that can push to the repo get this far.

- **First sign-in:** you're asked to set up a passkey or an app, and you get 10 **backup codes**. Each signs you in once if you lose your phone or passkey. Save them in your password manager.
- **Every sign-in after that:** choose "Use a passkey", "Enter an app code" or "Use a backup code".
- **Security page:** the **Security** button (bottom right in the editor) opens a panel where you add more passkeys, set up or move the authenticator app, make new backup codes and see recent sign-ins and wrong attempts. Changes there need a second step done in the last 10 minutes (signing in counts). There is no Security page of its own: the panel is part of the editor and only reads and changes the settings through `/api/2fa/settings/`, which answers nothing to a browser that hasn't finished the full sign-in.
- **Wrong answers:** after 5 wrong codes the sign-in is cancelled and its GitHub token revoked; after 10 in 15 minutes the account is locked for the rest of those 15 minutes, and after 20 in a day, for the rest of the day.
- **Passkeys belong to one address.** A passkey made on `my.guide` doesn't work on `<project>.pages.dev`. Sign in on the `base_url` address in `config.yml`.

**One-time setup (before this goes live), Cloudflare dashboard:**

1. Workers & Pages → KV → **Create a namespace** named `editor-auth`.
2. Workers & Pages → your project → Settings → **Bindings** → Add → KV namespace. Variable name **`EDITOR_AUTH`**, namespace `editor-auth`. Add it for **Production** (and Preview if you sign in to preview deploys).
3. Optional, recommended: Settings → Variables and Secrets → add **`EDITOR_GITHUB_USERS`** (type Text) with the GitHub usernames allowed to sign in, separated by commas (e.g. `your-name`). Anyone else is turned away even if they are a collaborator.
4. Redeploy (Deployments → latest → ⋯ → Retry deployment).
5. Sign in to the editor straight away and set up your passkey or app, so your account has its second step before anyone else could try.

Without the `EDITOR_AUTH` binding, sign-in stops with a message naming it; it never skips the second step.

**Locked out** (lost every passkey, the app and the backup codes): in Cloudflare, Workers & Pages → KV → `editor-auth` → find the key `user:<your GitHub user id>` (your id is at `https://api.github.com/users/<username>`) and delete it. The next sign-in starts the setup again. Only someone with access to the Cloudflare account can do this, so keep two-factor sign-in on Cloudflare too.

`GITHUB_REPO` must name your repository; the push check uses it, and sign-in stops with a message without it. Change it if the repo is renamed. The code is in `functions/api/2fa/` and `functions/_lib/2fa/`; the tests run with `npm test`.

## Inviting editors

Anyone you add as a collaborator on the GitHub repo (Settings → Collaborators) can sign in to `/admin/`. When city desks start editing, uncomment `publish_mode: editorial_workflow` in `config.yml`: their changes then wait as drafts on a board until you approve them.

## Using the editor on your computer

Run `npm run dev` in one Terminal window and `npx decap-server` in another, then open `http://localhost:4321/admin/`. No sign-in; changes are saved straight to your local files, so you still commit and push them in GitHub Desktop.

## Photos and the media library

Open Media (top left) or Choose an image on any photo field. You can pick several files at once or drop them onto the media library. Before upload, each photo is turned upright, scaled down to 2400 px on its long side (the largest size the site shows), stripped of camera and GPS data, and saved as a MozJPEG at quality 82. A 4 MB phone photo usually ends up at 300–700 KB; the build then makes the small AVIF and WebP files visitors download. Images with transparency stay PNG; SVG, GIF and other files are uploaded as they are. File names are cleaned up (`IMG 4821 Café.JPG` becomes `img-4821-cafe.jpg`) and never replace an existing file. Each file is saved to GitHub as its own commit, marked `[skip ci]` so it doesn't start a deploy of its own; the photo goes live with the Publish that uses it (the deploy badge lists these as "Saved, goes live with the next Publish"). The code is in `public/admin/uploads.js`; the settings are at the top.

Every field has a safe default: an empty or missing field falls back to something sensible instead of breaking the build. Layout, spacing and the design itself stay in the code.

## Drop photos onto a field

Drag a photo from your computer onto any image field (city guide and article covers, Bring home photos, share images…). The field lights up; on release the photo is compressed and uploaded exactly as in the media library, chosen for that field, and a green line confirms it. The media library does not need to be opened. If several files are dropped, the first is used.

## Shop photos from Instagram and other links

A shop's **Photos** are a list of rows, two to start with; **+ Add a photo** adds as many more as you like.

1. On Instagram, open the post, tap ⋯ (or Share) → **Copy link**, and paste it into a row. For a post with several photos, all of them show small under the link: click the one you want (or, on a row saved earlier, **Choose another photo from this post**). A link copied with `?img_index=3` starts on that photo.
2. The rest happens by itself: the site's server reads the post (`functions/api/instagram.js`), takes the photo at the largest size Instagram has (usually 1440 px), the account, and the day it was posted (read from the post's id, so it is exact, in the shop's time zone). The photo is compressed like every upload (below) and saved to the site's photos; the row shows it with the account and date, which you can still correct.
3. The first row is the **cover**: the photo on cards, lists, maps and the share image. **Set as cover** moves any row to the top. Drag rows by the handle (or use ↑ ↓) to set the order; the shop page shows the same order.
4. Press **Publish**. It waits until every photo has finished saving.

**Other links work the same way:** paste a page of the shop's own website, a LinkedIn post, a press article, or the address of a photo itself (right-click → Copy image address). The server (`functions/_lib/webphoto.js`) takes the page's share picture first and lists the page's other large photos under the link to choose from; logos, icons and vector art are skipped. The source fills in by itself (the site's name, or for LinkedIn who posted), and so does the date when the page gives one (for LinkedIn, read from the post's id). On the shop page these photos show a globe (or LinkedIn) icon and the source, linking to the page. Some sites block being read; then upload the photo yourself and type the source.

The shop page shows two 4:5 photos side by side across the full width (one at a time on phones). More than two scroll sideways (swipe, trackpad or mouse drag), with dots underneath; there are no arrows. Each Instagram photo shows the Instagram icon and the account bottom left, linking to the post, and the date it was posted bottom right ("14 Sep 2026").

**If a post can't be read** (private, deleted, age-restricted, or Instagram blocks the request), the row says so. Use **Upload a photo instead** and type the account and the date; the link is still kept for the photo's Instagram link. Video posts (reels) use their cover picture, and the shop page puts a play button on it that opens the post.

**Security:** only editors who finished the two-step sign-in can use it (the request carries the editor's GitHub token, checked against `EDITOR_GITHUB_USERS` and push access, and remembered as a hash for 10 minutes in `EDITOR_AUTH`), at most 120 posts per 10 minutes each. For Instagram links the server the address it reads itself from the post's short code, downloads photos only from Instagram's own image servers (`*.cdninstagram.com`, `*.fbcdn.net`) over https, checks every redirect, refuses anything that isn't a photo or is over 15 MB, and keeps no copy. Other links are checked before every fetch and after every redirect: http or https only, a name rather than an IP address, no user name or password, standard ports, never a local or internal name; pages are read up to 3 MB, only JPEG, PNG, WebP and AVIF photos up to 15 MB are kept, and a photo chosen in the editor must be one the page itself lists. Nothing needs setting up in Cloudflare beyond the two-step sign-in's `EDITOR_AUTH` binding.

`npm run photos:missing > missing-photos.csv` lists the shops with fewer than two photos, with their website and Instagram, to work through.

`npm run photos:unused` lists the uploaded photos that no shop, guide, article or setting uses any more (a photo that was replaced, or a deleted shop's); add `-- --delete` to remove them. Run it only when nobody has unpublished changes open in the editor. The editor reuses a photo it already saved when the same link or photo is picked again, so copies don't pile up.

Only use photos you have the right to publish: ask each shop for a written yes to show their posts. Crediting the account and linking to the post does not by itself give that right.

## Sharing and search panel

The preview pane of every page, shop, city guide and article starts with **Sharing and search**: the page as a Google result and as a shared link, warnings for titles over about 60 characters and descriptions over about 160, a check of the share image's size, and whether the live page already matches (it reads the published page). Links there open the Facebook sharing debugger, LinkedIn post inspector and Google rich results test for that address. After changing a share image, paste the address into the Facebook debugger and press Scrape again so WhatsApp and Messenger pick it up.

## Deploy status

The badge at the bottom left of every editor screen shows whether your latest change is on the live site: **Live**, **Going live** (building; it checks every few seconds right after a Publish), **Deploy failed**, or **Not connected** (not signed in to GitHub, or GitHub can't be reached). Click it for the history of the last 12 changes with how each deploy went. It reads the build result Cloudflare Pages posts on each commit in GitHub, using your editor sign-in; the code is in `public/admin/deploy-status.js`. It needs the Cloudflare Pages GitHub integration to be connected to the repo (the Git setup above).

## Holidays and closures

Public holidays are worked out automatically for every country with a city guide (`src/lib/holidays.ts`), including the moving ones (Easter, Ascension, Midsummer, Orthodox Easter) and a few city holidays (Berlin, Zurich, Madrid, Barcelona, Rome, Milan, Florence, Lisbon). Each one is either a day shops almost all close (Christmas, New Year, every holiday in Germany, Austria, Switzerland and Norway), which "open now", the open counts and the route planners treat as closed, or a day where it varies, which keeps a shop's usual hours and says to check.

For anything else, open the shop and add a line under **Holidays and closures**: a summer break (1–24 August), Christmas, a renovation, or special hours on one day (10:00-14:00 on Christmas Eve). Leave the hours empty for closed, and add a reason visitors will see. A shop's own dates win over public holidays, so a shop that opens on a holiday just adds that date with its hours. A city guide has the same list for dates that apply to every shop in the city. The shop page lists what's coming up in the next 60 days under the hours, and search engines get the dates too. Old dates can stay; they're ignored.

## Shopping practicalities

The Practical section of every city guide also shows four boxes: tax-free shopping (the minimum spend and how the refund works), Sundays and opening, sales seasons, and paying. They are written once per country under **Site settings → Shopping practicalities**, so every city in that country gets them. When a city is different (Sunday opening in Paris, Madrid or Amsterdam, say), fill in that line under **Shopping practicalities for this city** in the city guide; empty lines keep the country's. Change **Last checked** whenever you review them: tax-free rules do change.

## What the editor doesn't do

It edits content, not layout. Design, spacing and page structure still live in the code (`src/styles/global.css`, `src/pages/`).

## Changing the editor's address

Rename the `public/admin/` folder, and change `/admin/*` in `public/_headers` to match. That keeps casual bots away; what actually protects the editor is the GitHub sign-in and the second step.
