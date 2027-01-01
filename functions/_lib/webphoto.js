// Links to anything but Instagram → photo, source and date, for the shop editor's photo rows: a page of
// the shop's own website, a LinkedIn post, a press article, or the address of a photo itself.
// Used by functions/api/instagram.js; Instagram links go to functions/_lib/instagram.js instead.
//
// The page is read the way a link-preview crawler reads it:
//   - the photos: the page's share picture (og:image, twitter:image) first, then the large photos in
//     the page itself, so the editor can choose another one; the first is used to start with;
//   - the source: whose post it is (a LinkedIn post's author) or the site's own name (og:site_name),
//     else the site's address without "www.";
//   - the date: when the page says it was published (article:published_time, the page's structured
//     data, or for LinkedIn the post's id, which starts with the moment it was posted).
// A TikTok video is read from the data the page carries for its own player: the video's clean cover
// picture (TikTok's share picture is a wide card with a play button drawn on it), the account and the
// moment it was posted (also in the video's id), and that it's a video, so it shows like an Instagram one.
//
// Any public web address may be pasted, so every address is checked before it is fetched, and again
// after each redirect: http or https only, a name rather than an IP address, no user name or password,
// the standard ports, and never a local or internal name. Cloudflare's servers, where this runs, can't
// reach private networks anyway; the checks keep it that way wherever it runs. Pages and photos are
// read up to a size limit, and only real photos (JPEG, PNG, WebP, AVIF) are kept.

import { MAX_IMAGE, CRAWLER, BROWSER, fetchChecked, readLimited, contentType as typeOf, toBase64 } from "./fetch.js";

export class WebProblem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const MAX_PAGE = 3 * 1024 * 1024;
const MAX_CHOICES = 12;
const BLOCKED_NAME = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|example)$/i;

// A public web address, or null. Tidied: no #fragment.
export function safeWebUrl(input) {
  const text = String(input ?? "").trim();
  if (!text || text.length > 2048) return null;
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  if (u.port && !((u.protocol === "https:" && u.port === "443") || (u.protocol === "http:" && u.port === "80"))) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  // Names only: no IPv4 (in any spelling: 127.1, 0x7f.1, 2130706433), no [IPv6].
  if (!host.includes(".") || host.startsWith("[") || /^[0-9.]+$/.test(host) || /^(0x[0-9a-f]+\.?)+$/i.test(host) || /\.\d+$/.test(host)) return null;
  if (!/^[a-z0-9.-]+$/.test(host) || BLOCKED_NAME.test(host) || host.split(".").some((p) => !p || p.length > 63)) return null;
  u.hash = "";
  return u.toString();
}

const isLinkedIn = (url) => /(^|\.)linkedin\.com$/i.test(new URL(url).hostname);
const isTikTok = (url) => /(^|\.)tiktok\.com$/i.test(new URL(url).hostname);

// A TikTok video's address, written the one way the site links to it: { url, username, id }, or null.
// Short links (vm.tiktok.com/…) only become one after their redirect.
export function tikTokVideo(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!isTikTok(u.toString())) return null;
  const m = u.pathname.match(/^\/@([A-Za-z0-9._]{1,30})\/video\/(\d{8,22})\/?$/);
  return m ? { url: `https://www.tiktok.com/@${m[1]}/video/${m[2]}`, username: m[1], id: m[2] } : null;
}

// A TikTok video's id starts with the moment it went up: seconds since 1970, above the lowest 32 bits.
export function tikTokDate(id, now = Date.now()) {
  if (!/^\d{8,22}$/.test(String(id))) return null;
  const ms = Number(BigInt(id) >> 32n) * 1000;
  return ms > Date.UTC(2016, 0, 1) && ms < now + 864e5 ? new Date(ms).toISOString() : null;
}

// What a TikTok page's own data says about the video: { cover, username, postedAt }, or null.
function tikTokData(html) {
  const m = html.match(/<script\b[^>]*id\s*=\s*["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  let item;
  try { item = JSON.parse(m[1])?.__DEFAULT_SCOPE__?.["webapp.video-detail"]?.itemInfo?.itemStruct; } catch { return null; }
  if (!item || typeof item !== "object") return null;
  const v = item.video ?? {};
  const cover = [v.cover, v.originCover, v.zoomCover?.["960"]].find((c) => typeof c === "string" && c);
  const at = Number(item.createTime);
  return {
    cover: cover || null,
    username: typeof item.author?.uniqueId === "string" ? item.author.uniqueId : null,
    postedAt: at > 1.45e9 && at * 1000 < Date.now() + 864e5 ? new Date(at * 1000).toISOString() : null,
  };
}

// A LinkedIn post's id starts with the moment it went up: milliseconds since 1970, above the lowest 22 bits.
export function linkedInDate(url, now = Date.now()) {
  const m = String(url).match(/(?:activity|ugcPost|share)(?:-|:|%3A)(\d{18,20})/i);
  if (!m) return null;
  const ms = Number(BigInt(m[1]) >> 22n);
  return ms > Date.UTC(2003, 4, 1) && ms < now + 864e5 ? new Date(ms).toISOString() : null;
}

const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const attrs = (tag) => {
  const out = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
};
const clean = (s, max = 60) => {
  const t = decode(String(s ?? "")).replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
};
// Pictures that are never the photo: logos, icons, avatars, tracking pixels, vector art.
const NOT_A_PHOTO = /(^|[/_.-])(logos?|icons?|favicons?|sprites?|avatars?|badges?|placeholders?|spinner|loader|pixel|blank|emojis?|flags?)([/_.-]|$)|profile-display|\.(svg|gif|ico)(\?|$)|^data:/i;

function biggestFromSrcset(srcset) {
  const all = String(srcset).split(/,\s+(?=\S)/).map((s) => s.trim().split(/\s+/)).map(([src, w]) => ({ src, w: parseFloat(w) || 0 }));
  return all.filter((a) => a.src).sort((a, b) => b.w - a.w)[0]?.src || null;
}

// What a page says about itself. Returns { images, source, title, publishedAt }.
export function parsePage(html, pageUrl) {
  const head = html.slice(0, MAX_PAGE);
  const meta = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || a.itemprop || "").toLowerCase();
    if (key && a.content != null && !(key in meta)) meta[key] = a.content;
  }
  // Structured data (schema.org JSON-LD): the date, the author and the photo, where the page has them.
  let ld = {};
  for (const m of head.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (v) => Array.isArray(v) ? v.forEach(walk) : v && typeof v === "object" && (v["@graph"] ? walk(v["@graph"]) : (ld = { ...v, ...ld }));
      walk(JSON.parse(m[1].trim()));
    } catch { /* not valid JSON: ignored */ }
  }
  const ldImage = [ld.image].flat().map((i) => (typeof i === "string" ? i : i?.url)).filter((i) => typeof i === "string");
  const ldAuthor = [ld.author].flat().map((a) => (typeof a === "string" ? a : a?.name)).find((a) => typeof a === "string");

  const found = [];
  const add = (src) => {
    if (!src) return;
    let abs;
    try { abs = new URL(src.trim(), pageUrl).toString(); } catch { return; }
    // Over https (the same photo, as almost every site serves both), and for shops on Shopify, whose
    // photo addresses take a width, at a size worth keeping.
    let safe = safeWebUrl(abs.replace(/^http:/i, "https:"));
    if (safe && /\/cdn\/shop\//.test(safe)) { const u = new URL(safe); u.searchParams.set("width", "2048"); safe = u.toString(); }
    if (safe && !NOT_A_PHOTO.test(new URL(safe).pathname + new URL(safe).search) && !found.includes(safe)) found.push(safe);
  };
  // A TikTok video: its cover first, and never the share card with the play button drawn on it.
  const tt = isTikTok(pageUrl) ? tikTokVideo(pageUrl) : null;
  const ttData = tt ? tikTokData(head) : null;
  if (ttData?.cover) add(ttData.cover);
  else [meta["og:image:secure_url"], meta["og:image"], meta["og:image:url"], meta["twitter:image"], meta["twitter:image:src"], ...ldImage].forEach(add);
  // The rest of a TikTok page's pictures are avatars and other videos.
  for (const m of tt ? [] : head.matchAll(/<link\b[^>]*>/gi)) { const a = attrs(m[0]); if (/\bimage_src\b/i.test(a.rel ?? "")) add(a.href); }
  for (const m of tt ? [] : head.matchAll(/<(?:img|source)\b[^>]*>/gi)) {
    if (found.length >= MAX_CHOICES) break;
    const a = attrs(m[0]);
    const w = Number(a.width), hgt = Number(a.height);
    if ((w && w < 300) || (hgt && hgt < 300)) continue; // thumbnails and icons
    add(biggestFromSrcset(a.srcset ?? "") || biggestFromSrcset(a["data-srcset"] ?? "") || a["data-src"] || a["data-lazy-src"] || a.src);
  }

  const host = new URL(pageUrl).hostname.replace(/^www\./, "");
  let source = clean(meta["og:site_name"]) || host;
  if (isLinkedIn(pageUrl)) {
    // "… | Jane Example" or "Papier Peint on LinkedIn: …": the person or company who posted.
    const title = decode(meta["og:title"] ?? "");
    source = clean(ldAuthor) || clean(title.match(/\|\s*([^|]{2,60})$/)?.[1]) || clean(title.match(/^(.{2,60}?) on LinkedIn\b/)?.[1]) || "LinkedIn";
  }
  if (tt) source = ttData?.username || tt.username;
  const published = [meta["article:published_time"], meta["og:published_time"], meta["datepublished"], meta["date"], ld.datePublished, ld.uploadDate, ld.dateCreated]
    .map((d) => (typeof d === "string" ? new Date(d) : null)).find((d) => d && !isNaN(d) && d.getTime() > Date.UTC(1995, 0, 1) && d.getTime() < Date.now() + 864e5);
  return {
    images: found.slice(0, MAX_CHOICES),
    source,
    title: clean(meta["og:title"] ?? head.match(/<title[^>]*>([^<]*)/i)?.[1] ?? "", 120),
    publishedAt: (tt && (ttData?.postedAt || tikTokDate(tt.id))) || (isLinkedIn(pageUrl) && linkedInDate(pageUrl)) || (published ? published.toISOString() : null),
    video: !!tt || /^video/i.test(meta["og:type"] ?? "") || !!meta["og:video"] || !!meta["og:video:url"],
  };
}

const tooLarge = (what) => () => new WebProblem(`The ${what} is too large${what === "photo" ? " (over 15 MB)" : ""}.`, 413);

// Fetches an address, following at most 4 redirects, each one checked again.
async function get(start, fetchImpl, { ua = BROWSER, accept }) {
  let got;
  try {
    got = await fetchChecked(start, fetchImpl, safeWebUrl, { headers: { "User-Agent": ua, Accept: accept, "Accept-Language": "en-GB,en;q=0.8,fr;q=0.6" } }, 4);
  } catch { throw new WebProblem("That site didn't answer. Check the link, or upload the photo yourself.", 502); }
  if (!got) throw new WebProblem("That link leads somewhere that can't be read (too many redirects, or a private address).", 400);
  return got;
}

const PHOTO = /^image\/(jpeg|png|webp|avif)$/;

async function downloadPhoto(src, fetchImpl) {
  const { res } = await get(src, fetchImpl, { accept: "image/avif,image/webp,image/jpeg,image/png;q=0.9,image/*;q=0.5" });
  if (!res.ok) throw new WebProblem(`The photo's site answered ${res.status}. Try another photo, or upload it yourself.`, 502);
  const type = typeOf(res);
  if (!PHOTO.test(type)) throw new WebProblem("That isn't a photo (only JPEG, PNG, WebP and AVIF can be used).", 415);
  return { type, bytes: await readLimited(res, MAX_IMAGE, tooLarge("photo")) };
}


// The whole step: link in, everything the editor's photo row needs out. `image` picks one of the
// page's photos (as listed in `choices` before); `photo: false` sends only the list.
export async function importWeb(link, fetchImpl = fetch, { image: chosen = null, photo: wantPhoto = true } = {}) {
  const start = safeWebUrl(link);
  if (!start) throw new WebProblem("That link can't be used. Paste the full address of the page or photo (https://…).");
  let page = null, finalUrl = start, direct = null;
  for (const ua of isLinkedIn(start) ? [CRAWLER, BROWSER] : [BROWSER, CRAWLER]) {
    const { res, url } = await get(start, fetchImpl, { ua, accept: "text/html,application/xhtml+xml,image/avif,image/webp,image/*;q=0.8,*/*;q=0.5" });
    finalUrl = url;
    if (res.ok && PHOTO.test(typeOf(res))) { direct = { type: typeOf(res), bytes: await readLimited(res, MAX_IMAGE, tooLarge("photo")) }; break; }
    if (res.status === 404 || res.status === 410) throw new WebProblem("That page doesn't exist any more. Check the link.", 404);
    if (!res.ok || !/html|xml/.test(typeOf(res))) { try { await res.body?.cancel(); } catch {} continue; }
    page = parsePage(new TextDecoder().decode(await readLimited(res, MAX_PAGE, tooLarge("page"), { truncate: true })), url);
    if (page.images.length) break;
  }
  const host = new URL(finalUrl).hostname.replace(/^www\./, "");
  if (direct) {
    return { kind: "image", link: finalUrl, source: host, postedAt: null, video: false, choices: [], image: wantPhoto ? { type: direct.type, size: direct.bytes.length, data: toBase64(direct.bytes) } : null, note: null };
  }
  if (!page) throw new WebProblem("That site didn't let the page be read. Upload the photo yourself and type the source.", 502);
  if (!page.images.length) throw new WebProblem("No photo was found on that page. Paste the address of the photo itself (right-click it → Copy image address), or upload it.", 422);
  // A chosen photo must be one the page lists, so the editor can't be used to fetch anything else.
  const src = chosen ? page.images.find((i) => i === safeWebUrl(chosen)) : page.images[0];
  if (!src) throw new WebProblem("That photo isn't on the page any more. Paste the link again.", 409);
  let photo = null, note = null, used = src;
  if (wantPhoto) {
    try { photo = await downloadPhoto(src, fetchImpl); }
    catch (err) {
      // The share picture can be an SVG or blocked: try the page's next photos before giving up.
      if (chosen) throw err;
      for (const next of page.images.slice(1, 4)) {
        try { photo = await downloadPhoto(next, fetchImpl); used = next; note = "The page's first picture couldn't be used, so the next one was."; break; } catch { /* try the next */ }
      }
      if (!photo) throw err;
    }
  }
  const tt = tikTokVideo(finalUrl);
  return {
    kind: tt ? "tiktok" : isLinkedIn(finalUrl) ? "linkedin" : "web",
    link: tt?.url ?? finalUrl,
    source: page.source,
    title: page.title,
    postedAt: page.publishedAt,
    video: page.video,
    choices: page.images,
    chosen: used,
    image: photo && { type: photo.type, size: photo.bytes.length, data: toBase64(photo.bytes) },
    note,
  };
}
