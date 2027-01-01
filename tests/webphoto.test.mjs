// Tests for reading other links in the shop editor's photo rows: a shop's website, a LinkedIn post, a
// photo's own address. Run with: npm test. No site is contacted: a fake fetch plays them.
import test from "node:test";
import assert from "node:assert/strict";
import { safeWebUrl, linkedInDate, tikTokVideo, tikTokDate, parsePage, importWeb } from "../functions/_lib/webphoto.js";

test("only public web addresses are read", () => {
  assert.equal(safeWebUrl("papier.example.com/fr"), "https://papier.example.com/fr");
  assert.equal(safeWebUrl("https://www.cafe.be/a#x"), "https://www.cafe.be/a");
  assert.equal(safeWebUrl("https://shop.example.co.uk:443/x"), "https://shop.example.co.uk/x");
  for (const u of ["", "file:///etc/passwd", "javascript:alert(1)", "ftp://a.com/x", "https://127.0.0.1/", "http://2130706433/", "http://0x7f.1/",
    "https://[::1]/", "https://169.254.169.254/latest/meta-data", "http://localhost:8080/", "https://printer.local/", "https://a.internal/",
    "https://user:pw@shop.com/", "https://shop.com:8443/", "http://metadata/", "https://1.2.3.4/x"])
    assert.equal(safeWebUrl(u), null, u);
});

test("a LinkedIn post's date is read from its id", () => {
  assert.equal(linkedInDate("https://www.linkedin.com/posts/someone_slug-activity-6983339175290748929-rY1G"), "2022-10-05T08:16:43.557Z");
  assert.equal(linkedInDate("https://www.linkedin.com/feed/update/urn:li:activity:6983339175290748929/"), "2022-10-05T08:16:43.557Z");
  assert.equal(linkedInDate("https://www.linkedin.com/company/papier-peint"), null);
});

const PAGE = `<html><head><title>Papier Peint</title>
<meta property="og:site_name" content="Papier Peint">
<meta
  content="https://papier.example.com/cdn/shop/files/social.png?v=1"
  property="og:image">
<meta property="article:published_time" content="2026-03-02T10:00:00+01:00">
<link rel="icon" href="/favicon.png">
</head><body>
<img src="/logo.png"><img src="data:image/gif;base64,AA">
<img src="/a-small.jpg" width="40" height="40">
<img src="//cdn.shop-photos.net/big-1.jpg?w=800" srcset="//cdn.shop-photos.net/big-1.jpg?w=400 400w, //cdn.shop-photos.net/big-1.jpg?w=1600 1600w">
<img data-src="https://cdn.shop-photos.net/lazy.webp" src="data:image/gif;base64,AA">
<img src="http://169.254.169.254/latest/meta-data/x.jpg">
<img src="https://cdn.shop-photos.net/art.svg">
</body></html>`;

test("a page gives its share picture, its large photos, its name and date", () => {
  const p = parsePage(PAGE, "https://www.papier.example.com/");
  assert.equal(p.source, "Papier Peint");
  assert.equal(p.publishedAt, "2026-03-02T09:00:00.000Z");
  assert.deepEqual(p.images, [
    "https://papier.example.com/cdn/shop/files/social.png?v=1&width=2048",
    "https://cdn.shop-photos.net/big-1.jpg?w=1600",
    "https://cdn.shop-photos.net/lazy.webp",
  ]);
  const li = parsePage(`<meta property="og:title" content="Opening day! | Papier Peint"><meta property="og:image" content="https://media.licdn.com/dms/image/feedshare/1.jpg"><img src="https://media.licdn.com/dms/image/profile-displayphoto-shrink_200_200/x.jpg">`,
    "https://www.linkedin.com/posts/papier-peint_opening-activity-6983339175290748929-rY1G");
  assert.equal(li.source, "Papier Peint");
  assert.equal(li.publishedAt, "2022-10-05T08:16:43.557Z");
  assert.deepEqual(li.images, ["https://media.licdn.com/dms/image/feedshare/1.jpg"]);
  assert.equal(parsePage("<title>x</title>", "https://www.papier.example/").source, "papier.example");
});

function fakeWeb({ page = PAGE, imageType = "image/jpeg", redirect } = {}) {
  const seen = [];
  const fetchImpl = async (url, init = {}) => {
    seen.push(String(url));
    assert.equal(init.redirect, "manual", "redirects are never followed blindly");
    const u = new URL(url);
    if (redirect && u.pathname === "/go") return new Response(null, { status: 302, headers: { Location: redirect } });
    if (u.pathname.endsWith("/") || u.pathname === "/go") return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    return new Response(new Uint8Array(1234), { headers: { "Content-Type": imageType } });
  };
  return { fetchImpl, seen };
}

test("a page link becomes a photo, a source and a date, with the page's other photos to choose from", async () => {
  const { fetchImpl, seen } = fakeWeb();
  const out = await importWeb("https://www.papier.example.com/", fetchImpl);
  assert.equal(out.kind, "web");
  assert.equal(out.source, "Papier Peint");
  assert.equal(out.chosen, "https://papier.example.com/cdn/shop/files/social.png?v=1&width=2048");
  assert.equal(out.image.size, 1234);
  assert.equal(out.choices.length, 3);
  assert.ok(!seen.some((u) => u.includes("169.254")));
  const picked = await importWeb("https://www.papier.example.com/", fakeWeb().fetchImpl, { image: "https://cdn.shop-photos.net/lazy.webp" });
  assert.equal(picked.chosen, "https://cdn.shop-photos.net/lazy.webp");
  // Only a photo the page itself lists can be chosen.
  await assert.rejects(importWeb("https://www.papier.example.com/", fakeWeb().fetchImpl, { image: "https://evil.example.org/x.jpg" }), (e) => e.status === 409);
  const listOnly = await importWeb("https://www.papier.example.com/", fakeWeb().fetchImpl, { photo: false });
  assert.equal(listOnly.image, null);
});

test("a photo's own address is used as it is", async () => {
  const out = await importWeb("https://cdn.shop-photos.net/big-1.jpg", fakeWeb().fetchImpl);
  assert.equal(out.kind, "image");
  assert.equal(out.source, "cdn.shop-photos.net");
  assert.equal(out.image.type, "image/jpeg");
});

test("redirects to private addresses, non-photos and pages without photos are refused", async () => {
  await assert.rejects(importWeb("https://shop.com/go", fakeWeb({ redirect: "http://127.0.0.1/admin" }).fetchImpl), (e) => e.status === 400);
  await assert.rejects(importWeb("https://shop.com/go", fakeWeb({ redirect: "http://localhost/" }).fetchImpl), (e) => e.status === 400);
  await assert.rejects(importWeb("https://shop.com/", fakeWeb({ imageType: "image/svg+xml" }).fetchImpl), (e) => e.status === 415);
  await assert.rejects(importWeb("https://shop.com/", fakeWeb({ page: "<html><title>Hi</title></html>" }).fetchImpl), (e) => e.status === 422);
  await assert.rejects(importWeb("http://10.0.0.1/", fakeWeb().fetchImpl), (e) => e.status === 400);
});

// A TikTok video page, cut down to what's read: its share card (a wide picture with a play button drawn
// on it), an avatar, and the data the page carries for its own player.
const TIKTOK = `<html><head><meta property="og:image" content="https://p16-sign.tiktokcdn-us.com/share-card.jpeg">
<meta property="og:site_name" content="TikTok"></head><body><img src="https://p16-sign.tiktokcdn-us.com/avatar-big.jpeg" width="720" height="720">
<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { "webapp.video-detail": { itemInfo: { itemStruct: {
  createTime: "1736393901", author: { uniqueId: "_misslydi" },
  video: { cover: "https://p19-common-sign.tiktokcdn-us.com/tos/cover~tplv-tiktokx-origin.image?x=1", originCover: "https://p16-common-sign.tiktokcdn-us.com/tos/origin.image" },
} } } } })}</script></body></html>`;

test("a TikTok video gives its clean cover, the account and the day, and counts as a video", async () => {
  assert.deepEqual(tikTokVideo("https://www.tiktok.com/@_misslydi/video/7457754980989046058?is_from_webapp=1&sender_device=pc"),
    { url: "https://www.tiktok.com/@_misslydi/video/7457754980989046058", username: "_misslydi", id: "7457754980989046058" });
  assert.equal(tikTokVideo("https://www.tiktok.com/@_misslydi"), null);
  assert.equal(tikTokVideo("https://evil.example.org/@a/video/7457754980989046058"), null);
  assert.equal(tikTokDate("7457754980989046058"), "2025-01-09T03:38:12.000Z");

  const p = parsePage(TIKTOK, "https://www.tiktok.com/@_misslydi/video/7457754980989046058");
  assert.deepEqual(p.images, ["https://p19-common-sign.tiktokcdn-us.com/tos/cover~tplv-tiktokx-origin.image?x=1"]);
  assert.equal(p.source, "_misslydi");
  assert.equal(p.publishedAt, "2025-01-09T03:38:21.000Z");
  assert.equal(p.video, true);
  // Without the player's data: the share card, and the account and day from the address.
  const bare = parsePage(`<meta property="og:image" content="https://p16-sign.tiktokcdn-us.com/share-card.jpeg">`, "https://www.tiktok.com/@_misslydi/video/7457754980989046058");
  assert.equal(bare.source, "_misslydi");
  assert.equal(bare.publishedAt, "2025-01-09T03:38:12.000Z");
  assert.equal(bare.video, true);

  const fetchImpl = async (url) => {
    const u = new URL(url);
    if (u.hostname === "vm.tiktok.com") return new Response(null, { status: 301, headers: { Location: "https://www.tiktok.com/@_misslydi/video/7457754980989046058?_r=1&_t=x" } });
    if (u.hostname === "www.tiktok.com") return new Response(TIKTOK, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    return new Response(new Uint8Array(99), { headers: { "Content-Type": "image/jpeg" } });
  };
  const out = await importWeb("https://vm.tiktok.com/ZMabc123/", fetchImpl);
  assert.equal(out.kind, "tiktok");
  assert.equal(out.link, "https://www.tiktok.com/@_misslydi/video/7457754980989046058");
  assert.equal(out.source, "_misslydi");
  assert.equal(out.video, true);
  assert.equal(out.image.size, 99);
});
