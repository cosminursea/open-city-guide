// Tests for reading Instagram post links (the shop editor's photo rows). Run with: npm test
// Instagram itself is never contacted: its pages and photo servers are played by a fake fetch.
import test from "node:test";
import assert from "node:assert/strict";
import { parsePostUrl, codeToId, idToDate, parseEmbed, safeImageUrl, importPost } from "../functions/_lib/instagram.js";
import { onRequest as instagram } from "../functions/api/instagram.js";

test("post links are recognised however they are copied", () => {
  const base = "https://www.instagram.com/p/C4kmYXCLLvz/";
  for (const link of [
    "https://www.instagram.com/p/C4kmYXCLLvz/",
    "https://www.instagram.com/p/C4kmYXCLLvz/?igsh=MWQ1ZGUxMzBkMA==",
    "instagram.com/p/C4kmYXCLLvz",
    "http://instagram.com/papierpeint/p/C4kmYXCLLvz/",
    "https://m.instagram.com/reel/C4kmYXCLLvz/",
    "  https://instagr.am/p/C4kmYXCLLvz/  ",
  ]) assert.equal(parsePostUrl(link)?.url, base, link);
  assert.deepEqual(parsePostUrl("https://www.instagram.com/p/C4kmYXCLLvz/?img_index=3"), { code: "C4kmYXCLLvz", slide: 3, url: `${base}?img_index=3` });
  assert.equal(parsePostUrl("https://www.instagram.com/p/C4kmYXCLLvz/?img_index=99")?.slide, 1);
});

test("anything that isn't an Instagram post is refused", () => {
  for (const link of [
    "", "papier-peint", "https://www.instagram.com/papierpeint/", "https://www.instagram.com/stories/papierpeint/123/",
    "https://instagram.com.evil.example/p/C4kmYXCLLvz/", "https://evil.example/instagram.com/p/C4kmYXCLLvz/",
    "https://user:pw@www.instagram.com/p/C4kmYXCLLvz/", "https://www.instagram.com:8443/p/C4kmYXCLLvz/",
    "javascript:alert(1)//instagram.com/p/C4kmYXCLLvz/", "file:///etc/passwd", "https://www.instagram.com/p/../../x/",
    "https://www.instagram.com/p/a%2F..%2Fb/", "https://169.254.169.254/p/C4kmYXCLLvz/",
  ]) assert.equal(parsePostUrl(link), null, link);
});

test("the date a post went up is read from its id or short code", () => {
  // A Papier Peint post from 16 March 2024 (id and short code of the same post).
  assert.equal(codeToId("C4kmYXCLLvz"), 3324951224673680371n);
  assert.equal(idToDate("3324951224673680371"), "2024-03-16T10:31:35.005Z");
  assert.equal(idToDate(codeToId("C4kmYXCLLvz")), "2024-03-16T10:31:35.005Z");
  assert.equal(idToDate("12"), null, "before Instagram existed");
  assert.equal(idToDate("not a number"), null);
});

test("photos are only downloaded from Instagram's own image servers", () => {
  assert.ok(safeImageUrl("https://scontent-ord5-2.cdninstagram.com/v/t51/x.jpg?stp=1"));
  assert.ok(safeImageUrl("https://scontent.xx.fbcdn.net/v/x.jpg"));
  for (const u of ["http://scontent.cdninstagram.com/x.jpg", "https://cdninstagram.com.evil.example/x.jpg", "https://evil.example/cdninstagram.com/x.jpg",
    "https://127.0.0.1/x.jpg", "https://scontent.cdninstagram.com:8080/x.jpg", "https://a@scontent.cdninstagram.com/x.jpg", "data:image/png;base64,AA=="])
    assert.equal(safeImageUrl(u), null, u);
});

// An embed page as Instagram serves it, reduced to the parts that are read.
const IMG = (n, w) => `https://scontent-ord5-2.cdninstagram.com/v/${n}_${w}.jpg?stp=dst-jpg_e35`;
const node = (n) => ({ id: `33249512213266292${n}`, display_url: IMG(n, 1080), display_resources: [640, 1440, 1080].map((w) => ({ src: IMG(n, w), config_width: w, config_height: w * 1.25 })), is_video: false, owner: { username: "papierpeint" } });
const embed = (media) => `<html><script>{"require":[["PolarisEmbedSimple","init",[],[{"contextJSON":${JSON.stringify(JSON.stringify({ context: {}, gql_data: { shortcode_media: media } }))}}]]]}</script></html>`;
const SIDECAR = { ...node(0), __typename: "GraphSidecar", id: "3324951224673680371", edge_sidecar_to_children: { edges: [1, 2, 3].map((n) => ({ node: node(n) })) } };

test("the embed page gives the largest photo, the right slide and the account", () => {
  const first = parseEmbed(embed(SIDECAR), 1);
  assert.equal(first.image, IMG(1, 1440));
  assert.equal(first.width, 1440);
  assert.equal(first.username, "papierpeint");
  assert.equal(first.slides, 3);
  assert.equal(parseEmbed(embed(SIDECAR), 3).image, IMG(3, 1440));
  const missing = parseEmbed(embed(SIDECAR), 7);
  assert.equal(missing.slideMissing, true);
  assert.equal(parseEmbed("<html>Log in to see this post</html>"), null);
  // The older layout, with the photo in an <img> tag.
  const old = parseEmbed(`<img class="EmbeddedMediaImage" alt="x" src="${IMG(9, 640)}" srcset="${IMG(9, 640)} 640w,${IMG(9, 1080)} 1080w"><span class="UsernameText">papierpeint</span>`);
  assert.equal(old.image, IMG(9, 1080));
  assert.equal(old.username, "papierpeint");
});

function fakeInstagram({ page = embed(SIDECAR), pageStatus = 200, imageUrl, imageType = "image/jpeg", imageBytes = 2048, redirectTo } = {}) {
  const seen = [];
  const fetchImpl = async (url, init = {}) => {
    seen.push(String(url));
    assert.equal(init.redirect, "manual", "redirects are never followed blindly");
    const u = new URL(url);
    if (u.hostname === "www.instagram.com") return new Response(page, { status: pageStatus, headers: { "Content-Type": "text/html" } });
    if (redirectTo) return new Response(null, { status: 302, headers: { Location: redirectTo } });
    return new Response(new Uint8Array(imageBytes), { status: 200, headers: { "Content-Type": imageType } });
  };
  return { fetchImpl, seen };
}

test("a link becomes a photo, an account and a date", async () => {
  const { fetchImpl, seen } = fakeInstagram();
  const out = await importPost("https://www.instagram.com/p/C4kmYXCLLvz/?img_index=2&igsh=x", fetchImpl);
  assert.equal(seen[0], "https://www.instagram.com/p/C4kmYXCLLvz/embed/captioned/");
  assert.equal(seen[1], IMG(2, 1440));
  assert.equal(out.post, "https://www.instagram.com/p/C4kmYXCLLvz/?img_index=2");
  assert.equal(out.username, "papierpeint");
  assert.equal(out.postedAt, "2024-03-16T10:31:35.005Z");
  assert.equal(out.image.type, "image/jpeg");
  assert.equal(out.image.size, 2048);
  assert.equal(Buffer.from(out.image.data, "base64").length, 2048);
});

test("a post with several photos offers each one, small, to choose from", async () => {
  assert.deepEqual(parseEmbed(embed(SIDECAR), 1).choices.map((c) => [c.slide, c.thumb]), [1, 2, 3].map((n) => [n, IMG(n, 640)]));
  assert.deepEqual(parseEmbed(embed(node(0)), 1).choices, [], "a single photo has nothing to choose");
  const { fetchImpl, seen } = fakeInstagram();
  const out = await importPost("https://www.instagram.com/p/C4kmYXCLLvz/", fetchImpl, { photo: false });
  assert.equal(out.image, null);
  assert.deepEqual(out.choices.map((c) => c.slide), [1, 2, 3]);
  assert.match(out.choices[0].thumb, /^data:image\/jpeg;base64,/);
  assert.ok(!seen.includes(IMG(1, 1440)), "only the small pictures are downloaded");
  const only = await importPost("https://www.instagram.com/p/C4kmYXCLLvz/?img_index=2", fakeInstagram().fetchImpl, { choices: false });
  assert.deepEqual(only.choices, []);
  assert.equal(only.image.size, 2048);
  // A picture from anywhere but Instagram's servers is left out, never fetched.
  const evil = { ...SIDECAR, edge_sidecar_to_children: { edges: [{ node: node(1) }, { node: { ...node(2), display_resources: [{ src: "http://169.254.169.254/x", config_width: 640 }] } }] } };
  const mixed = fakeInstagram({ page: embed(evil) });
  assert.deepEqual((await importPost("instagram.com/p/C4kmYXCLLvz/", mixed.fetchImpl, { photo: false })).choices.map((c) => c.slide), [1]);
  assert.ok(!mixed.seen.some((u) => u.includes("169.254")));
});

test("a photo address off Instagram's servers, a redirect elsewhere, a huge file or a non-photo is refused", async () => {
  const evil = embed({ ...node(0), display_resources: [{ src: "https://169.254.169.254/latest/meta-data", config_width: 9999 }] });
  await assert.rejects(importPost("instagram.com/p/C4kmYXCLLvz/", fakeInstagram({ page: evil }).fetchImpl), /Instagram's own servers/);
  await assert.rejects(importPost("instagram.com/p/C4kmYXCLLvz/", fakeInstagram({ redirectTo: "http://localhost/admin" }).fetchImpl), /Instagram's own servers/);
  await assert.rejects(importPost("instagram.com/p/C4kmYXCLLvz/", fakeInstagram({ imageBytes: 16 * 1024 * 1024 }).fetchImpl), /too large/);
  await assert.rejects(importPost("instagram.com/p/C4kmYXCLLvz/", fakeInstagram({ imageType: "text/html" }).fetchImpl), /isn't a photo/);
  await assert.rejects(importPost("instagram.com/p/C4kmYXCLLvz/", fakeInstagram({ page: "<html>Log in</html>" }).fetchImpl), (e) => e.status === 422);
  await assert.rejects(importPost("https://example.com/p/C4kmYXCLLvz/", fakeInstagram().fetchImpl), (e) => e.status === 400);
});

// ---------------------------------------------------------------- The endpoint

const SITE = "https://guide.example";
const post = (body, headers = {}) => new Request(`${SITE}/api/instagram`, {
  method: "POST", body: JSON.stringify(body),
  headers: { Origin: SITE, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json", Authorization: "Bearer gho_1234567890abcdefghijklmnop", ...headers },
});

function withGitHub(fn, { push = true, login = "editor", tokenOk = true, id = 1 } = {}) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u === "https://api.github.com/user") return tokenOk ? Response.json({ id, login }) : new Response("", { status: 401 });
    if (u.startsWith("https://api.github.com/repos/")) return Response.json({ permissions: { push } });
    return fakeInstagram().fetchImpl(u, { redirect: "manual" });
  };
  return fn().finally(() => { globalThis.fetch = real; });
}

test("the endpoint answers editors who may push to the repo, and nobody else", async () => {
  await withGitHub(async () => {
    const ok = await instagram({ request: post({ url: "https://www.instagram.com/p/C4kmYXCLLvz/" }), env: { GITHUB_REPO: "example/guide" } });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).username, "papierpeint");
    assert.equal((await instagram({ request: post({ url: "x" }, { Authorization: "" }), env: { GITHUB_REPO: "example/guide" } })).status, 401);
    assert.equal((await instagram({ request: post({ url: "x" }, { Origin: "https://evil.example" }), env: { GITHUB_REPO: "example/guide" } })).status, 403);
    assert.equal((await instagram({ request: post({ url: "x" }, { "Sec-Fetch-Site": "cross-site" }), env: { GITHUB_REPO: "example/guide" } })).status, 403);
    assert.equal((await instagram({ request: post({ url: "x" }, { "Content-Type": "text/plain" }), env: { GITHUB_REPO: "example/guide" } })).status, 415);
    assert.equal((await instagram({ request: new Request(`${SITE}/api/instagram`), env: { GITHUB_REPO: "example/guide" } })).status, 405);
    assert.equal((await instagram({ request: post({ url: "http://localhost/p/C4kmYXCLLvz/" }), env: { GITHUB_REPO: "example/guide" } })).status, 400);
    assert.equal((await instagram({ request: post({ url: "x" }), env: { GITHUB_REPO: "example/guide", EDITOR_GITHUB_USERS: "someoneelse" } })).status, 403);
  });
  await withGitHub(async () => assert.equal((await instagram({ request: post({ url: "x" }), env: { GITHUB_REPO: "example/guide" } })).status, 403), { push: false });
  await withGitHub(async () => assert.equal((await instagram({ request: post({ url: "x" }), env: { GITHUB_REPO: "example/guide" } })).status, 401), { tokenOk: false });
});

test("the endpoint limits how many posts an editor reads in a row", async () => {
  const kv = new Map();
  const env = { GITHUB_REPO: "example/guide", EDITOR_AUTH: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) } };
  const cached = new Map();
  globalThis.caches = { default: { match: async (r) => cached.has(r.url) ? new Response(cached.get(r.url)) : undefined, put: async (r, res) => void cached.set(r.url, await res.text()) } };
  await withGitHub(async () => {
    for (let i = 0; i < 120; i++) assert.equal((await instagram({ request: post({ url: "instagram.com/p/C4kmYXCLLvz/" }), env })).status, 200);
    assert.equal((await instagram({ request: post({ url: "instagram.com/p/C4kmYXCLLvz/" }), env })).status, 429);
  }, { id: 2 });
  delete globalThis.caches;
  assert.ok(![...kv.keys()].some((k) => k.includes("gho_")), "tokens are only kept hashed");
  assert.ok(![...kv.keys()].some((k) => k.startsWith("ig-rate:")), "the count costs no KV writes");
  assert.ok([...cached.keys()].some((k) => k.includes("ig-rate")), "the count is kept in the cache");
});
