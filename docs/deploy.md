# Putting it online

The site is static, so any host can serve it. The server parts (forms, editor sign-in, password page, cookie rules by country) are [Cloudflare Pages Functions](https://developers.cloudflare.com/pages/functions/) in `functions/`, and the free plan is enough to start.

There is no database to run. Content lives in your GitHub repository as JSON files. Sign-ins and rate limits use Cloudflare's key-value store, which the setup command creates for you.

You need a GitHub account, a Cloudflare account, and Node.js 22.12 or newer. Allow about 20 minutes for everything, or 5 for the site alone.

## 1. Put it on GitHub

Make an empty repository, then in this folder:

```bash
npm install
npm run setup          # name, address, repository
git init && git add . && git commit -m "First version"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
git push -u origin main
```

No domain yet? Use `https://YOUR-PROJECT.pages.dev` as the address, and run `npm run setup` again when you have one.

(If you cloned this project, run `rm -rf .git` first so you start with your own history.)

## 2. Connect Cloudflare Pages

Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick the repository. Then:

- Framework preset: **Astro**
- Build command: `npm run build`
- Build output directory: `dist`

Save and deploy. A minute or two later the site is at `https://YOUR-PROJECT.pages.dev`. From now on every push to `main` publishes it, and every other branch gets a preview link.

For your own domain: the Pages project → Custom domains → Set up a custom domain. **If you don't need the editor or the forms, you're finished.**

## 3. Turn on the editor and the forms

```bash
npm run cloudflare
```

It signs you in to Cloudflare, creates the storage, walks you through the GitHub sign-in app with the exact addresses to paste, and sends your secrets straight to Cloudflare. Email for the forms ([Resend](https://resend.com)) and the spam check ([Turnstile](https://www.cloudflare.com/products/turnstile/)) are optional questions at the end.

Commit the `wrangler.jsonc` it writes and push. It holds no secrets. Once it exists, change those settings in the file, not in the dashboard.

To send email, verify your domain in Resend and check the sender in `src/data/forms.json`. Without an email key or a webhook, the forms tell visitors that the message couldn't be sent.

## 4. Sign in

Open `/admin/` on your site, sign in with GitHub, and add a passkey. Do it straight away, and save the backup codes. More in [the browser editor](editor.md).

## If something goes wrong

| You see | Do this |
|---|---|
| "redirect_uri is not associated with this application" | The callback URL in the GitHub app must be exactly your address plus `/api/callback` |
| "GITHUB_CLIENT_ID is not set", "GITHUB_REPO is not set" or "EDITOR_AUTH store is missing" | Commit and push `wrangler.jsonc`, then wait for the deploy |
| The sign-in window stays open | `base_url` in `public/admin/config.yml` must be the address you opened the editor on |
| A passkey isn't accepted | Passkeys belong to one address. One made on `pages.dev` doesn't work on your own domain |
| The form says it couldn't send | Check `RESEND_API_KEY`, and that the sender's domain is verified in Resend |

## Settings in Cloudflare

`npm run cloudflare` sets most of these. To do it by hand, without `wrangler.jsonc`: Workers & Pages → your project → Settings → Variables and Secrets, or Bindings. All are optional until you use the feature. Redeploy after changing any of them.

| Name | Kind | For |
|---|---|---|
| `GITHUB_CLIENT_ID` | Text | Editor sign-in |
| `GITHUB_CLIENT_SECRET` | Secret | Editor sign-in |
| `GITHUB_REPO` | Text | Editor sign-in: the repository, `your-name/your-guide` |
| `EDITOR_AUTH` | KV binding | Editor sign-in: the second step |
| `EDITOR_GITHUB_USERS` | Text | Who may sign in, separated by commas. Recommended |
| `ALLOWED_ORIGINS` | Text | Other addresses the editor may be opened from. Rarely needed |
| `RESEND_API_KEY` | Secret | Sending the forms by email |
| `PUBLIC_TURNSTILE_SITE_KEY` | Text | Spam check on the forms, read at build time. Or `turnstileSiteKey` in `src/data/site.json` |
| `TURNSTILE_SECRET_KEY` | Secret | Spam check on the forms |
| `FORM_GUARD` | KV binding | One worldwide rate limit for the forms |
| `SITE_PASSWORD` | Secret | Hides the whole site behind a password |

To run the functions on your computer, copy `.dev.vars.example` to `.dev.vars`, then `npm run build && npx wrangler pages dev dist`.

## Hide the whole site behind a password

`functions/_middleware.js` shows a small sign-in page before anything else, then remembers the visitor for 30 days. It is off until you add a secret: Cloudflare dashboard → Workers & Pages → your project → Settings → Variables and Secrets → add `SITE_PASSWORD` (Production, and Preview if you want the preview links locked too), then redeploy. Secrets only apply to deployments made after you add them. Changing the password signs everyone out; delete the secret to make the site public again. `/api/` stays open so the editor's GitHub sign-in and the forms still work. While locked, pages are sent with `noindex`.

## Spam protection on the forms

All four forms (suggest an address, report a bug, city desk, newsletter) post to `functions/api/form.js`, which checks each message in this order:

1. **Same site only.** The post must come from one of the site's own pages; anything else is refused.
2. **Honeypot.** A hidden field people never see. Bots that fill it get a "thank you" and nothing is sent.
3. **Rate limit.** At most 5 messages per 10 minutes and 20 per day from one visitor. IP addresses are hashed, never stored.
4. **Cloudflare Turnstile.** A free "are you human" check. Most visitors never see it; a small box appears only when Cloudflare isn't sure. It loads only when someone starts filling in a form.
5. **Content checks.** Messages stuffed with links (more than 2 in a suggestion, 3 in a bug report) or with link markup are dropped quietly. The same message sent twice in a day is delivered once. Email addresses must be a single plain address, so the reply-to can't be used to add other recipients.

Steps 1–3 and 5 work as they are. **Turnstile needs a one-time setup (5 minutes):**

1. Cloudflare dashboard → Turnstile → Add widget. Name it `my.guide`, add the hostnames `my.guide` and `<project>.pages.dev`, choose **Managed**, and create it. Copy the **Site key** and the **Secret key**.
2. Workers & Pages → your project → Settings → Variables and Secrets, for **Production** (and Preview if you test there):
   - `PUBLIC_TURNSTILE_SITE_KEY` = the site key (a plain variable; it's read when the site is built and is public anyway)
   - `TURNSTILE_SECRET_KEY` = the secret key (type **Secret**)
3. Deployments → Retry the latest deployment, so the build picks up the site key.

Once the secret is set, a message without a valid Turnstile answer is refused. If you ever need to switch the check off, delete `TURNSTILE_SECRET_KEY` and `PUBLIC_TURNSTILE_SITE_KEY` and redeploy. The forms need JavaScript while Turnstile is on.

**Stricter rate limit (recommended, optional):** without it, each Cloudflare data centre counts separately. For one shared count: Workers & Pages → KV → Create a namespace `form-guard`, then in the Pages project → Settings → Bindings → Add → KV namespace, variable name `FORM_GUARD`, pick `form-guard`, and redeploy. You can also add a rate-limiting rule in the domain's Security → WAF for the path `/api/form` (the free plan includes one rule) as an extra layer in front.

## Cookie banner

`src/components/CookieConsent.astro` (markup), `src/scripts/consent.ts` (logic) and `functions/api/region.js` (which rules apply where). The only optional category is analytics; saved shops and the view preference sit in the browser's local storage and are listed as essential.

- **Strict by default.** Visitors from the EU/EEA, UK, Switzerland, Brazil, South Africa, Kenya, Nigeria, India, South Korea, Thailand, Quebec and anywhere unknown must accept before analytics load.
- **Notice and opt-out** for the US, rest of Canada, Australia, New Zealand, Singapore, Hong Kong and Japan: analytics run, the banner tells people and lets them opt out. Edit the `OPT_OUT` list in `functions/api/region.js` to change this.
- **Global Privacy Control** is always honoured as a "no".
- Reject is as prominent as Accept, there is no cookie wall, and "Cookie settings" in the footer reopens the choices. Change `VERSION` in `consent.ts` to ask everyone again (for example after adding a new service).
- The country comes from Cloudflare, so it works once deployed. Locally the endpoint does not exist and the banner behaves as strict.
- This is a sensible default, not legal advice. Have the wording in `/privacy/` checked before relying on it.

## Build speed

Resizing photos (AVIF, WebP) and drawing the share images are the slow parts of a build. Both are cached in `node_modules/.astro/` (`assets/` for photos, `og/` for share images; a share image is redrawn only when its text, its photo or `src/lib/og-render.ts` changes). With the cache warm a build takes seconds instead of minutes; without it, every deploy redoes everything.

**Turn on Cloudflare's build cache (one time):** Workers & Pages → your project → Settings → Builds → **Build cache** → Enable. The first deploy afterwards is still slow and fills the cache; the ones after it reuse it. If deploys are still slow, delete the cache from the same page and redeploy once.

**Where the minute goes.** With the cache warm, the build itself (`npm run build`) takes under 10 seconds. The rest of the roughly one minute from Publish to live is Cloudflare's own work on every deploy: noticing the commit, starting a build machine, cloning the repo, restoring the cache, installing packages and copying the result to its network. That part can't be shortened from the code. Two things keep it from getting longer:

- Photo uploads are saved with `[skip ci]` (see Media above), so a Publish never waits behind a build started by its own photos.
- If you Publish several changes quickly, Cloudflare skips the queued builds a newer one replaces, so the last change goes live one build after it was made.

The deploy badge in the editor shows how long each deploy took ("built in …"), read from the GitHub Deployment Cloudflare Pages reports for the commit. If GitHub has none, it shows "live after …", the time from the change to the site being live.

## Security

- **Headers:** `public/_headers` sets a Content-Security-Policy, HSTS, no-framing and other protections on every page. If you add an outside service (video, font host, new analytics), add its address to the policy there, or the browser will block it.
- **API:** `functions/api/_middleware.js` adds the same kind of headers to the sign-in, form and Instagram endpoints. The Instagram endpoint only answers signed-in editors and only fetches from Instagram (see [the editor](editor.md)). The form endpoint accepts posts only from this site, limits size and file types, and filters spam (see "Spam protection on the forms").
- **Editor text:** markdown from the editor is cleaned in `src/lib/markdown.ts` before it is shown; menu and footer links are checked in `src/lib/settings.ts`.
- **Editor script:** the editor's code is pinned to one version with a fingerprint in `public/admin/index.html`.
- **Editor sign-in:** GitHub, then a passkey or authenticator-app code checked on the server (see [the editor](editor.md)). The GitHub token is only handed to the editor after both.
- **Secrets** live only in Cloudflare (Variables and Secrets), never in the repo. `.env` files are git-ignored.
- Outside the code: keep two-factor sign-in on the GitHub and Cloudflare accounts, and protect the `main` branch on GitHub.

## Another host

`npm run build` writes the site to `dist/`. On a host without Cloudflare's functions the pages, filters, saved lists, maps and routes all work. The forms, the editor's sign-in and the password page need porting; the cookie banner falls back to its strictest setting. `_headers` and `_redirects` also work on Netlify.
