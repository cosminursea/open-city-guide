<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/cover-dark.png">
  <img src="docs/images/cover-light.png" alt="Open City Guide: make a guide to the shops you love, city by city. Line drawings of European landmarks in a row.">
</picture>

[![Checks](https://github.com/cosminursea/open-city-guide/actions/workflows/ci.yml/badge.svg)](https://github.com/cosminursea/open-city-guide/actions/workflows/ci.yml)
[![WCAG 2.2 AA](https://img.shields.io/badge/target-WCAG_2.2_AA-black)](docs/accessibility.md)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-black)](LICENSE)
[![Built with Astro](https://img.shields.io/badge/built%20with-Astro-black)](https://astro.build)

Everyone has a list of places they send friends to. Open City Guide turns yours into a website: a page for each shop, a guide for each city and a walking route for the afternoon.

It also works for cafés, galleries or anything else with an address and opening hours. Content is plain JSON, maps need no API key, and it can start on Cloudflare's free plan. The online editor also uses Cloudflare's key-value storage.

**[Try it](https://cosminursea.github.io/open-city-guide/)** · **[Quick start](#quick-start)** · **[Put it online](#put-it-online)** · **[Make it yours](#make-it-yours)** · **[Contribute](#contributing)**

![A row of sample shops, each with an Open badge and a Save button](docs/images/city.png)

The [live demo](https://cosminursea.github.io/open-city-guide/) shows the site with invented shops. Forms and the editor need the Cloudflare setup below, so they don’t work there.

## For visitors

<table>
  <tr>
    <td width="33%"><img src="docs/images/phone-home.png" alt="Home page on a phone, with search and the number of shops open now"></td>
    <td width="33%"><img src="docs/images/phone-shop.png" alt="A shop page on a phone"></td>
    <td width="33%"><img src="docs/images/phone-route.png" alt="A walking route through three saved shops, with times between stops"></td>
  </tr>
  <tr>
    <td valign="top"><b>See what's open.</b> Live, in the shop's own time zone, with lunch breaks, dated closures and public holidays for supported countries.</td>
    <td valign="top"><b>Know before you go.</b> What to look for, why it's worth the trip and how to get there.</td>
    <td valign="top"><b>Walk it.</b> Saved shops become a route for the day. No account needed.</td>
  </tr>
</table>

Also included: search, filters, maps, city guides, themed articles, and export to PDF or Google Maps.

## For editors

- **Edit in the browser.** Shops, guides, articles, menus and page sections.
- **Sign in without a new password.** GitHub first, then a passkey or authenticator code, with backup codes.
- **Drop in photos.** They are resized and compressed before upload, and location data is removed.
- **Share nicely.** Preview images, a sitemap and structured data are made at build time.
- **Hear from readers.** Suggestion, newsletter and bug forms, with optional spam protection.
- **Start with a cover.** 30 European cities have their own landmark drawing, used until you add a photo.

## Quick start

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/cosminursea/open-city-guide.git my-guide
cd my-guide
npm install
npm run dev
```

Open http://localhost:4321. The sample site has three cities and 15 invented shops, with pictures drawn for this project.

To try the editor, keep that running and open a second terminal in the same folder:

```bash
npx decap-server
```

Then go to http://localhost:4321/admin/. There is no sign-in on your computer, and changes save straight to your files.

## Put it online

**1. Add your details**

```bash
npm run setup
```

It asks for your guide's name, address and GitHub repository. No domain yet? Use `https://YOUR-PROJECT.pages.dev` as the address. To remove the sample shops too, run `npm run setup -- --empty`.

**2. Push it to your own GitHub repository**

Create an empty repository on GitHub, then:

```bash
rm -rf .git
git init -b main
git add .
git commit -m "First version"
git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
git push -u origin main
```

**3. Connect Cloudflare Pages**

Choose your repository, with the build command `npm run build` and the output folder `dist`. Your site is now live, and every push to `main` updates it.

**4. Turn on the editor and the forms (optional)**

```bash
npm run cloudflare
```

It creates the key-value storage, guides you through the GitHub sign-in app and sends your secrets straight to Cloudflare. Commit and push the `wrangler.jsonc` it writes, then open `/admin/` on your site and add a passkey.

The [deployment guide](docs/deploy.md) covers each step in more detail, and common problems.

## Make it yours

| To change | Go to |
|---|---|
| Name, tagline, logo, menu, footer | `src/data/site.json` |
| Home and About pages | `src/data/home.json`, `src/data/about.json` |
| Categories and features | `src/data/taxonomy.json` |
| Small texts on every page | `src/data/labels.json` |
| Tax-free, Sunday and sales notes | `src/data/practical.json` |
| Shops, city guides, articles | `src/content/` |
| Type, colour and grid | `src/styles/global.css` |

Everything except the styles can also be edited in the browser.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Runs the site on your computer |
| `npm run build` | Builds it into `dist/` |
| `npm run preview` | Shows the built site on your computer |
| `npm test` | Runs the automated tests |
| `npm run setup` | Sets the name, address and repository |
| `npm run cloudflare` | Sets up the editor and forms in Cloudflare |
| `npm run photos:missing` | Lists shops with fewer than two photos |
| `npm run photos:unused` | Lists uploaded photos that nothing uses |
| `npx decap-server` | Lets you use the editor on your computer |

## Documentation

- [Writing content](docs/content.md)
- [Putting it online](docs/deploy.md)
- [The browser editor](docs/editor.md)
- [Accessibility](docs/accessibility.md)

## Security and accessibility

The project has a content security policy, rate limits on sensitive actions, and keeps secrets out of the code. It has not had an independent security audit. To report a vulnerability, see [SECURITY.md](SECURITY.md).

The target is WCAG 2.2 AA. Automated checks cover only part of that standard, so read [what was checked and the known limits](docs/accessibility.md).

## Before you go live

- **Photos:** use only pictures you have permission to publish. A credit or a link is not permission.
- **Legal pages:** the privacy and terms pages are starting points, not legal advice.
- **Practical notes:** tax-free rules, holidays and sales dates change. Check them for your cities.

## Built with

[Astro](https://astro.build), [MapLibre](https://maplibre.org), [OpenFreeMap](https://openfreemap.org), [Decap CMS](https://decapcms.org) and [Cloudflare Pages](https://pages.cloudflare.com).

## Contributing

Bug reports, public holidays for more countries and new landmark drawings are all welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). Use it for anything, including paid work, and keep the copyright notice. Other software it uses is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Made by [@cosminursea](https://github.com/cosminursea).
