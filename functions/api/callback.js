// GitHub sign-in for the browser editor (Decap CMS), step 2 of 2.
// GitHub sends the editor back here with a one-time code. We swap it for a token using the
// client secret (which never reaches the browser). The token is not handed over yet: it waits on
// the server until the second step (passkey, authenticator app or backup code) is done at
// /api/2fa/login/ (functions/api/2fa/, functions/_lib/2fa/). Only then does the editor window get it,
// with postMessage, and only if that window is on this site (or on ALLOWED_ORIGINS, if set).
import { startLogin, Problem, allowedOrigins, readCookie } from "../_lib/2fa/flow.js";

const STATE_COOKIE = "decap_oauth_state";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const origins = allowedOrigins(env, url.origin);
  const clearCookie = `${STATE_COOKIE}=; Path=/api/callback; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
  const reply = (status, content) =>
    new Response(handoffPage(status, content, origins), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": clearCookie, "Cache-Control": "no-store" },
    });

  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return reply("error", { message: "GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET is not set in the Pages project." });
  }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = readCookie(request, STATE_COOKIE);
  if (url.searchParams.get("error")) {
    return reply("error", { message: url.searchParams.get("error_description") ?? url.searchParams.get("error") });
  }
  if (!code || !state || !expected || state !== expected) {
    return reply("error", { message: "Sign-in expired or was tampered with. Close this window and try again." });
  }

  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "open-city-guide-cms-auth" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${url.origin}/api/callback`,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    return reply("error", { message: data.error_description ?? data.error ?? `GitHub answered ${res.status}` });
  }
  try {
    const next = await startLogin(env, request, data.access_token);
    next.headers.append("Set-Cookie", clearCookie);
    return next;
  } catch (err) {
    if (!(err instanceof Problem)) console.error("2fa:", err?.stack ?? err);
    return reply("error", { message: err instanceof Problem ? err.message : "Sign-in failed. Close this window and try again." });
  }
}

// The popup page. Decap's handshake: the popup says "authorizing:github" to its opener, the
// opener echoes it back, and the popup then sends the result to that opener's origin.
function handoffPage(status, content, origins) {
  const message = `authorization:github:${status}:${JSON.stringify(content)}`;
  // Escape "<" so nothing in the payload can close the <script> tag.
  const js = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Signing in…</title>
<style>body{margin:0;padding:48px 32px;background:#fff;color:#000;font:17px/1.5 "Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}p{margin:0;font-size:1.375rem;letter-spacing:-.01em}</style></head>
<body><p>${status === "success" ? "Signed in. This window will close." : "Sign-in failed. You can close this window."}</p>
<script>
(function () {
  var allowed = ${js(origins)};
  var message = ${js(message)};
  if (!window.opener) return;
  window.addEventListener("message", function (e) {
    if (allowed.indexOf(e.origin) === -1 || e.data !== "authorizing:github") return;
    window.opener.postMessage(message, e.origin);
    ${status === "success" ? "setTimeout(function () { window.close(); }, 250);" : ""}
  });
  window.opener.postMessage("authorizing:github", "*");
})();
</script></body></html>`;
}
