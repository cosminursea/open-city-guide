// Password gate for the whole site. While the SITE_PASSWORD secret is set (Cloudflare dashboard → Workers & Pages →
// your project → Settings → Variables and Secrets), every page asks for it on a small sign-in page first, then
// remembers the visitor for 30 days in a signed cookie. Remove the secret and the site is public again.
// Changing the password signs everyone out, because the cookie is signed with it.
// /api/ stays open so the editor's GitHub sign-in and the forms keep working; those endpoints have their own checks.

import { SITE_NAME_HTML } from "./_lib/site.js";

const enc = new TextEncoder();
const COOKIE = "gate";
const DAYS = 30;
const PATH = "/_gate";

async function sign(text, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
  return Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Compares two strings in constant time by hashing them first, so length and content leak nothing.
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// True when the request carries a cookie we signed that hasn't expired.
export async function signedIn(request, secret) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]{64})(?:;|$)`).exec(request.headers.get("Cookie") ?? "");
  if (!m || Number(m[1]) < Date.now() / 1000) return false;
  return same(m[2], await sign(m[1], secret));
}

// Only addresses on this site: "/paris/" yes, "//evil.example" and "https://..." no.
export function safeNext(value) {
  return typeof value === "string" && /^\/(?![/\\])/.test(value) && !/[\r\n]/.test(value) ? value : "/";
}

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function page(next, error) {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="light dark">
<title>${SITE_NAME_HTML}</title><link rel="icon" href="/favicon.svg">
<style>
:root{--bg:#fff;--fg:#000;--muted:rgba(0,0,0,.62);--line:rgba(0,0,0,.26)}
@media(prefers-color-scheme:dark){:root{--bg:#000;--fg:#fff;--muted:rgba(255,255,255,.64);--line:rgba(255,255,255,.3)}}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--fg);font:17px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
form{width:100%;max-width:340px;display:grid;gap:14px}
h1{margin:0 0 6px;font-size:1.25rem;font-weight:600;letter-spacing:-.01em}
input,button{font:inherit;height:48px;border-radius:999px;border:1px solid var(--line);padding:0 20px;background:transparent;color:var(--fg)}
input:focus-visible,button:focus-visible{outline:2px solid var(--fg);outline-offset:3px}
button{border:0;background:var(--fg);color:var(--bg);font-weight:500;cursor:pointer}
button:hover{opacity:.85}
p{margin:0;font-size:.9375rem;color:var(--muted)}
.err{color:var(--fg);font-weight:500}
</style></head><body>
<form method="post" action="${PATH}">
<h1>${SITE_NAME_HTML}</h1>
<p>This site is private. Enter the password to continue.</p>
${error ? '<p class="err" role="alert">That password is not right.</p>' : ""}
<input type="hidden" name="next" value="${esc(next)}">
<input type="password" name="password" placeholder="Password" autocomplete="current-password" aria-label="Password" required autofocus>
<button type="submit">Continue</button>
</form></body></html>`;
  return new Response(html, {
    status: 401,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

export async function onRequest({ request, env, next }) {
  if (!env.SITE_PASSWORD) return next();
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/")) return next();

  if (request.method === "POST" && url.pathname === PATH) {
    let form;
    try { form = await request.formData(); } catch { return page("/", false); }
    const target = safeNext(form.get("next"));
    if (!(await same(String(form.get("password") ?? ""), env.SITE_PASSWORD))) {
      await new Promise((r) => setTimeout(r, 1000)); // slows down guessing
      return page(target, true);
    }
    const expires = String(Math.floor(Date.now() / 1000) + DAYS * 86400);
    return new Response(null, {
      status: 303,
      headers: {
        Location: target,
        "Cache-Control": "no-store",
        "Set-Cookie": `${COOKIE}=${expires}.${await sign(expires, env.SITE_PASSWORD)}; Max-Age=${DAYS * 86400}; Path=/; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }

  if (await signedIn(request, env.SITE_PASSWORD)) {
    const res = await next();
    const out = new Response(res.body, res);
    out.headers.set("Cache-Control", "private, no-store");
    out.headers.set("X-Robots-Tag", "noindex, nofollow");
    return out;
  }

  if (request.method === "GET" && (request.headers.get("Accept") ?? "").includes("text/html")) {
    return page(safeNext(url.pathname + url.search), false);
  }
  return new Response("Password required", { status: 401, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
}
