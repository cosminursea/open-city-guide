// Runs for every /api/ answer. The site-wide headers in public/_headers only cover static files,
// so the API answers get theirs here: never cached, never shown inside another site's frame,
// never indexed, and the sign-in page can run nothing but its own inline hand-off script.
// A page that sets its own, stricter policy keeps it (the two-step pages use a per-request nonce).
export async function onRequest({ next }) {
  const res = await next();
  const out = new Response(res.body, res);
  const h = out.headers;
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "DENY");
  h.set("Referrer-Policy", "no-referrer");
  h.set("X-Robots-Tag", "noindex, nofollow");
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  if (!h.has("Content-Security-Policy")) h.set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if (!h.has("Cache-Control")) h.set("Cache-Control", "no-store");
  return out;
}
