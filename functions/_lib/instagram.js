// Instagram post links → photo, username and date, for the shop editor's photo rows.
// Used by functions/api/instagram.js; the editor side is public/admin/instagram-photos.js.
//
// Instagram has no open API for other people's posts, so this reads the post's public embed page
// (the one Instagram itself serves to sites that embed a post), as a link-preview crawler does:
//   - the photo: the largest size Instagram offers (usually 1440 px wide), never the cropped square
//     used for link previews; for a post with several photos, the one the link points at (?img_index=2);
//   - the username: the post's owner;
//   - the date: worked out from the post's id, which starts with the moment it was posted, so it is
//     exact and never depends on how the page is laid out.
//
// Only the post address is ever built from what the editor pasted (from its short code, after checking
// it), and photos are only downloaded from Instagram's own image servers, so the server can't be
// pointed at anything else.

import { MAX_IMAGE, CRAWLER, BROWSER, fetchChecked, readLimited, contentType, toBase64 } from "./fetch.js";

export class InstagramProblem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com", "instagr.am", "www.instagr.am"]);
const CODE = /^[A-Za-z0-9_-]{6,48}$/;
// Instagram's photo servers: scontent-xyz.cdninstagram.com, and the older *.fbcdn.net ones.
const IMAGE_HOST = /^(?:[a-z0-9-]+\.)*(?:cdninstagram\.com|fbcdn\.net)$/i;
const MAX_SLIDE = 20;
const MAX_PAGE = 4 * 1024 * 1024;

// "https://www.instagram.com/p/C4kmYXCLLvz/?img_index=2&igsh=…" → { code, slide: 2, url }. Accepts /p/, /reel/,
// /reels/ and /tv/ links, with or without the username in front, from the app's Share → Copy link too.
export function parsePostUrl(input) {
  const text = String(input ?? "").trim();
  if (!text || text.length > 2048) return null;
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port) return null;
  if (!HOSTS.has(u.hostname.toLowerCase())) return null;
  const parts = u.pathname.split("/").filter(Boolean);
  const at = parts.findIndex((p) => /^(p|reel|reels|tv)$/.test(p));
  if (at < 0 || at > 1 || !CODE.test(parts[at + 1] ?? "")) return null;
  const code = parts[at + 1];
  const n = Number(u.searchParams.get("img_index"));
  const slide = Number.isInteger(n) && n >= 1 && n <= MAX_SLIDE ? n : 1;
  return { code, slide, url: `https://www.instagram.com/p/${code}/${slide > 1 ? `?img_index=${slide}` : ""}` };
}

// The moment a post went up, from its id: Instagram ids start with the milliseconds since
// 2011-08-24 21:07:01.721 UTC (the bits above the lowest 23). The short code is that id written in
// Instagram's own base-64 alphabet, so the date can be read from either.
const EPOCH = 1314220021721n;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export function codeToId(code) {
  if (!CODE.test(code ?? "")) return null;
  let n = 0n;
  for (const ch of code.slice(0, 11)) n = n * 64n + BigInt(ALPHABET.indexOf(ch));
  return n;
}
export function idToDate(id, now = Date.now()) {
  let n;
  try { n = BigInt(id); } catch { return null; }
  if (n < 1n << 33n) return null; // less than a second after the id clock started: not a post id
  const ms = Number((n >> 23n) + EPOCH);
  // Instagram began in October 2010; anything outside its life is not a real post id.
  return ms > Date.UTC(2010, 9, 1) && ms < now + 864e5 ? new Date(ms).toISOString() : null;
}

const unescapeHtml = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#064;/g, "@");
const USERNAME = /^[A-Za-z0-9._]{1,30}$/;

// The smallest size of a photo that is still sharp as a thumbnail (about 320 px wide or more).
function smallest(node) {
  const all = [...(node.display_resources ?? [])].filter((r) => r && typeof r.src === "string").sort((a, b) => (a.config_width ?? 0) - (b.config_width ?? 0));
  return (all.find((r) => (r.config_width ?? 0) >= 320) ?? all[all.length - 1])?.src ?? node.display_url ?? node.thumbnail_src ?? null;
}

// What the embed page says about the post. Returns { image, width, height, username, id, video, slides }
// or null when the page has no photo (a private, deleted or age-restricted post).
export function parseEmbed(html, slide = 1) {
  let media = null;
  const m = html.match(/"contextJSON":"((?:[^"\\]|\\.)*)"/);
  if (m) {
    try { media = JSON.parse(JSON.parse(`"${m[1]}"`))?.gql_data?.shortcode_media ?? null; } catch { media = null; }
  }
  if (media && typeof media === "object") {
    const children = (media.edge_sidecar_to_children?.edges ?? []).map((e) => e?.node).filter(Boolean);
    const node = slide > 1 && children[slide - 1] ? children[slide - 1] : children.length && slide === 1 ? children[0] : media;
    const best = [...(node.display_resources ?? [])].filter((r) => r && typeof r.src === "string")
      .sort((a, b) => (b.config_width ?? 0) - (a.config_width ?? 0))[0];
    const image = best?.src ?? node.display_url ?? node.thumbnail_src ?? null;
    const username = media.owner?.username ?? node.owner?.username ?? null;
    if (image) {
      return {
        image,
        width: best?.config_width ?? node.dimensions?.width ?? null,
        height: best?.config_height ?? node.dimensions?.height ?? null,
        username: USERNAME.test(username ?? "") ? username : null,
        id: /^\d{6,30}$/.test(String(media.id ?? "")) ? String(media.id) : null,
        video: !!node.is_video,
        slides: children.length || 1,
        slideMissing: slide > 1 && !children[slide - 1],
        // Every photo in a post with several, small, for the editor to choose from.
        choices: children.length > 1 ? children.slice(0, MAX_SLIDE).map((c, i) => ({ slide: i + 1, thumb: smallest(c), video: !!c.is_video })).filter((c) => c.thumb) : [],
      };
    }
  }
  // Older layout: the photo as an <img class="EmbeddedMediaImage" srcset="…"> and the name in UsernameText.
  const tag = html.match(/<img[^>]*class="EmbeddedMediaImage"[^>]*>/)?.[0];
  if (!tag) return null;
  const srcset = tag.match(/srcset="([^"]*)"/)?.[1];
  const options = srcset ? unescapeHtml(srcset).split(",").map((s) => s.trim().split(/\s+/)).map(([src, w]) => ({ src, w: parseInt(w, 10) || 0 })) : [];
  options.sort((a, b) => b.w - a.w);
  const src = options[0]?.src ?? unescapeHtml(tag.match(/src="([^"]*)"/)?.[1] ?? "");
  if (!src) return null;
  const username = html.match(/class="UsernameText"[^>]*>([^<]+)</)?.[1]?.trim() ?? null;
  return { image: src, width: options[0]?.w || null, height: null, username: USERNAME.test(username ?? "") ? username : null, id: null, video: false, slides: 1, slideMissing: slide > 1, choices: [] };
}

// Only Instagram's own photo servers, over https, on the standard port.
export function safeImageUrl(src) {
  let u;
  try { u = new URL(src); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port || !IMAGE_HOST.test(u.hostname)) return null;
  return u.toString();
}

const tooLarge = () => new InstagramProblem("The photo is too large (over 15 MB).", 413);

// The post's embed page, read the way a link-preview crawler reads it; a browser's reading is tried
// when Instagram answers the crawler with a sign-in page.
async function embedInfo(post, fetchImpl) {
  let reached = false;
  for (const ua of [CRAWLER, BROWSER]) {
    let res;
    try {
      res = await fetchImpl(`https://www.instagram.com/p/${post.code}/embed/captioned/`, {
        headers: { "User-Agent": ua, Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-GB,en;q=0.8" },
        redirect: "manual",
      });
    } catch { continue; }
    if (res.status === 404) throw new InstagramProblem("Instagram says this post doesn't exist. Check the link, or upload the photo yourself.", 404);
    if (res.status !== 200) continue;
    reached = true;
    const html = new TextDecoder().decode(await readLimited(res, MAX_PAGE, tooLarge));
    const info = parseEmbed(html, post.slide);
    if (info) return info;
  }
  throw reached
    ? new InstagramProblem("Instagram didn't show this post's photo. It may be private, deleted or age-restricted. Upload the photo yourself and type the username and date.", 422)
    : new InstagramProblem("Instagram didn't answer. Try again in a minute, or upload the photo yourself and type the username and date.", 502);
}

// Downloads the photo from Instagram's image servers, following at most 3 redirects, each checked again.
async function download(src, fetchImpl, max = MAX_IMAGE) {
  const got = await fetchChecked(src, fetchImpl, safeImageUrl, { headers: { "User-Agent": CRAWLER, Accept: "image/avif,image/webp,image/jpeg,image/*;q=0.8" } }, 3);
  if (!got) throw new InstagramProblem("The photo's address isn't on Instagram's own servers, so it wasn't downloaded.", 502);
  const { res } = got;
  if (!res.ok) throw new InstagramProblem(`Instagram's photo server answered ${res.status}. Try again in a minute.`, 502);
  const type = contentType(res);
  if (!/^image\/(jpeg|png|webp|avif|heic|heif)$/.test(type)) throw new InstagramProblem("Instagram sent something that isn't a photo.", 502);
  return { type, bytes: await readLimited(res, max, tooLarge) };
}

const MAX_THUMB = 1024 * 1024;

// The small pictures of a post's photos, as data: addresses, so the editor shows them without
// contacting Instagram itself. A picture that can't be had is left out.
export async function thumbnails(choices, fetchImpl) {
  const out = await Promise.all(choices.map(async (c) => {
    try {
      const t = await download(c.thumb, fetchImpl, MAX_THUMB);
      return { slide: c.slide, video: c.video, thumb: `data:${t.type};base64,${toBase64(t.bytes)}` };
    } catch { return null; }
  }));
  return out.filter(Boolean);
}

// The whole step: link in, everything the editor's photo row needs out. With photo: false only the
// choice of photos in the post is sent (to pick another one later); with choices: false only the photo.
export async function importPost(link, fetchImpl = fetch, { photo: wantPhoto = true, choices: wantChoices = true } = {}) {
  const post = parsePostUrl(link);
  if (!post) throw new InstagramProblem("That isn't a link to an Instagram post. On the post, tap ⋯ (or Share), then Copy link, and paste it here.");
  const info = await embedInfo(post, fetchImpl);
  const [photo, choices] = await Promise.all([
    wantPhoto ? download(info.image, fetchImpl) : null,
    wantChoices ? thumbnails(info.choices, fetchImpl) : [],
  ]);
  const postedAt = idToDate(info.id ?? codeToId(post.code));
  return {
    post: info.slideMissing ? `https://www.instagram.com/p/${post.code}/` : post.url,
    code: post.code,
    slide: info.slideMissing ? 1 : post.slide,
    slides: info.slides,
    username: info.username,
    postedAt,
    video: info.video,
    width: info.width,
    height: info.height,
    image: photo && { type: photo.type, size: photo.bytes.length, data: toBase64(photo.bytes) },
    choices,
    note: info.slideMissing ? `This post has ${info.slides} photo${info.slides === 1 ? "" : "s"}, so the first one was used.` : info.video ? "This post is a video: its cover picture was used." : null,
  };
}
