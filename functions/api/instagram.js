// POST /api/instagram  { "url": "https://www.instagram.com/p/…/", "photo"?: false, "choices"?: false }
// For the shop editor's photo rows: reads an Instagram post and answers with its photo (as base64),
// the username and when it was posted, and for a post with several photos, small pictures of each to
// choose from ("photo": false sends only those, "choices": false only the photo).
// Any other link (a shop's website, a LinkedIn post, a photo's own address) is read the same way, with
// the page's photos to choose from ("image": one of them). The reading itself is in functions/_lib/instagram.js
// and functions/_lib/webphoto.js.
//
// Only for people signed in to the editor: the request carries the editor's GitHub token, which is
// only handed out after the second sign-in step, and it must belong to someone who may sign in
// (EDITOR_GITHUB_USERS, push access to the repo). Answers are never cached and only this site's own
// pages may ask.
import { InstagramProblem, importPost, parsePostUrl } from "../_lib/instagram.js";
import { WebProblem, importWeb } from "../_lib/webphoto.js";
import { Problem, checkGitHubUser } from "../_lib/2fa/flow.js";
import { sha256, b64url, utf8 } from "../_lib/2fa/crypto.js";
import { json, sameSiteJson, readBody } from "../_lib/http.js";
import { counters } from "../_lib/counter.js";

const MAX_BODY = 4 * 1024;
// Per editor: enough to fill a city in one sitting, far too few to use the site as a scraper.
const LIMIT = 120, WINDOW = 10 * 60;
const CHECKED_FOR = 10 * 60;

export async function onRequest({ request, env }) {
  try {
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, { headers: { Allow: "POST" } });
    sameSiteJson(request);
    const token = (request.headers.get("authorization") ?? "").match(/^Bearer ([\w-]{20,255})$/)?.[1];
    if (!token) throw new Problem("Sign in to the editor first.", 401);
    const body = await readBody(request, MAX_BODY);
    if (typeof body.url !== "string") throw new Problem("Bad request", 400);
    const who = await editor(env, token);
    await rateLimit(who.id);
    // An Instagram post, or any other page or photo (functions/_lib/webphoto.js).
    if (parsePostUrl(body.url)) return json({ kind: "instagram", ...(await importPost(body.url, fetch, { photo: body.photo !== false, choices: body.choices !== false })) });
    return json(await importWeb(body.url, fetch, { photo: body.photo !== false, image: typeof body.image === "string" ? body.image : null }));
  } catch (err) {
    if (err instanceof InstagramProblem || err instanceof WebProblem || err instanceof Problem) return json({ error: err.message }, err.status);
    console.error("instagram:", err?.stack ?? err);
    return json({ error: "Something went wrong reading that post. Try again, or upload the photo yourself." }, 500);
  }
}

// Who is asking, checked with GitHub. A token that passed is remembered (as a hash) for a few
// minutes in EDITOR_AUTH, so a shop's photo rows don't each ask GitHub again.
async function editor(env, token) {
  const kv = env.EDITOR_AUTH && typeof env.EDITOR_AUTH.get === "function" ? env.EDITOR_AUTH : null;
  const key = `ig-editor:${b64url(await sha256(utf8(token)))}`;
  if (kv) {
    const known = await kv.get(key);
    if (known) return JSON.parse(known);
  }
  let who;
  try { who = await checkGitHubUser(env, token); } catch (err) {
    if (err instanceof Problem && err.status === 502) throw new Problem("Your editor sign-in has expired. Sign out, sign in again, then paste the link once more.", 401);
    throw err;
  }
  if (kv) await kv.put(key, JSON.stringify(who), { expirationTtl: CHECKED_FOR });
  return who;
}

// Counted in Cloudflare's cache of the data centre that answers (an editor stays on one), with this
// worker's memory as a floor (functions/_lib/counter.js). Not in KV: one write per photo used up half
// the free plan's 1,000 daily KV writes in a day of filling cities.
const rate = counters("ig-rate");
async function rateLimit(id) {
  const key = `ig-rate:${id}:${Math.floor(Date.now() / 1000 / WINDOW)}`;
  if ((await rate.count(key)) >= LIMIT) throw new Problem("That's a lot of posts in a few minutes. Wait ten minutes, then carry on.", 429);
  await rate.hit(key, WINDOW * 2);
}
