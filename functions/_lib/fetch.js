// Reading other sites safely, for the shop editor's photo rows: shared by functions/_lib/instagram.js
// (Instagram posts) and functions/_lib/webphoto.js (any other link). Each of them decides which
// addresses may be read; this file only follows redirects by hand, checking every one, and stops
// reading past a size limit.

export const MAX_IMAGE = 15 * 1024 * 1024;
export const CRAWLER = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
export const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

// Fetches an address, following at most `hops` redirects. `check` gets every address, the first one and
// each redirect's, and returns the address to fetch or null to refuse it. Resolves with { res, url }, or
// null when an address was refused or there were too many redirects.
export async function fetchChecked(start, fetchImpl, check, init, hops) {
  let url = check(start);
  for (let hop = 0; url && hop <= hops; hop++) {
    const res = await fetchImpl(url, { ...init, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      url = next ? check(new URL(next, url).toString()) : null;
      continue;
    }
    return { res, url };
  }
  return null;
}

// The body, up to `max` bytes. Past that, `tooLarge()` is thrown, or with `truncate` what was read so
// far is kept (a long page: its start has the head, which is all that's needed).
export async function readLimited(res, max, tooLarge, { truncate = false } = {}) {
  if (!truncate && Number(res.headers.get("content-length") ?? 0) > max) throw tooLarge();
  const reader = res.body?.getReader();
  if (!reader) {
    const b = new Uint8Array(await res.arrayBuffer());
    if (b.length <= max) return b;
    if (truncate) return b.subarray(0, max);
    throw tooLarge();
  }
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.byteLength > max) {
      try { await reader.cancel(); } catch {}
      if (truncate) break;
      throw tooLarge();
    }
    size += value.byteLength;
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

export const contentType = (res) => (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();

export const toBase64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
