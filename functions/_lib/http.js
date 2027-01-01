// Requests and answers for the editor's JSON endpoints (functions/api/2fa/, functions/api/instagram.js).
import { Problem } from "./2fa/flow.js";

// A JSON answer that is never cached, with extra headers and Set-Cookie lines when given.
export function json(body, status = 200, { headers = {}, cookies = [] } = {}) {
  const h = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(JSON.stringify(body), { status, headers: h });
}

// Only this site's own pages may call these: a JSON post from elsewhere needs a CORS preflight we
// never answer, the Origin must be ours, and the cookies are SameSite=Strict on top.
export function sameSiteJson(request) {
  const url = new URL(request.url);
  const site = request.headers.get("sec-fetch-site");
  if (request.headers.get("origin") !== url.origin || (site && site !== "same-origin")) throw new Problem("Forbidden", 403);
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) throw new Problem("Unsupported content type", 415);
}

// The request's JSON object, read up to `max` bytes. An empty body, or JSON that isn't an object, gives {}.
export async function readBody(request, max) {
  if (Number(request.headers.get("content-length") ?? 0) > max) throw new Problem("Too large", 413);
  const text = await request.text();
  if (text.length > max) throw new Problem("Too large", 413);
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { throw new Problem("Bad request", 400); }
}
