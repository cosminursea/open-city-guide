import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest, signedIn, safeNext } from "../functions/_middleware.js";

const env = { SITE_PASSWORD: "secret" };
const next = async () => new Response("page");
const get = (path, { cookie, accept = "text/html", e = env } = {}) =>
  onRequest({ request: new Request("https://example.com" + path, { headers: { Accept: accept, ...(cookie ? { Cookie: cookie } : {}) } }), env: e, next });
const post = (password, nextPath = "/paris/", e = env) =>
  onRequest({
    request: new Request("https://example.com/_gate", { method: "POST", body: new URLSearchParams({ password, next: nextPath }) }),
    env: e,
    next,
  });
const cookieOf = (res) => res.headers.get("Set-Cookie").split(";")[0];

test("open when no password is set", async () => {
  const res = await get("/", { e: {} });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "page");
});

test("shows the sign-in page to visitors, keeping where they were going", async () => {
  const res = await get("/paris/?a=1");
  assert.equal(res.status, 401);
  const html = await res.text();
  assert.match(html, /type="password"/);
  assert.match(html, /name="next" value="\/paris\/\?a=1"/);
  assert.equal(res.headers.get("X-Robots-Tag"), "noindex, nofollow");
});

test("non-page requests get a plain 401", async () => {
  const res = await get("/images/a.jpg", { accept: "image/avif,*/*" });
  assert.equal(res.status, 401);
  assert.equal(await res.text(), "Password required");
});

test("wrong password shows an error and sets no cookie", async () => {
  const res = await post("nope");
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("Set-Cookie"), null);
  assert.match(await res.text(), /not right/);
});

test("right password sets a signed cookie that unlocks the site", async () => {
  const res = await post("secret");
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("Location"), "/paris/");
  assert.match(res.headers.get("Set-Cookie"), /HttpOnly; Secure; SameSite=Lax/);
  const ok = await get("/paris/", { cookie: cookieOf(res) });
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), "page");
});

test("a forged, expired or other-password cookie is refused", async () => {
  const good = cookieOf(await post("secret"));
  const [name, value] = good.split("=");
  const [exp, mac] = value.split(".");
  assert.equal((await get("/", { cookie: `${name}=${exp}.${"0".repeat(64)}` })).status, 401);
  assert.equal((await get("/", { cookie: `${name}=${Number(exp) + 999}.${mac}` })).status, 401);
  const past = Math.floor(Date.now() / 1000) - 10;
  assert.equal(await signedIn(new Request("https://x", { headers: { Cookie: `${name}=${past}.${mac}` } }), "secret"), false);
  assert.equal((await get("/", { cookie: good, e: { SITE_PASSWORD: "changed" } })).status, 401);
});

test("redirect target stays on this site", () => {
  assert.equal(safeNext("/a/b?c=1"), "/a/b?c=1");
  for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example", "evil", "/a\r\nSet-Cookie: x", null]) assert.equal(safeNext(bad), "/");
});

test("/api/ stays open", async () => {
  assert.equal((await get("/api/auth")).status, 200);
});
