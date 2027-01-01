// Tests for the shared reading of other sites (functions/_lib/fetch.js): every redirect is checked,
// redirects are limited, and bodies stop at a size limit. Run with: npm test. No site is contacted.
import test from "node:test";
import assert from "node:assert/strict";
import { fetchChecked, readLimited, toBase64 } from "../functions/_lib/fetch.js";

const allowOk = (u) => (new URL(u).hostname.endsWith("ok.test") ? u : null);
const redirect = (to) => new Response(null, { status: 302, headers: { location: to } });

test("every redirect is checked, and refused addresses are never fetched", async () => {
  const asked = [];
  const fake = async (url, init) => {
    asked.push(url);
    assert.equal(init.redirect, "manual");
    if (url === "https://a.ok.test/") return redirect("/b");
    if (url === "https://a.ok.test/b") return redirect("https://evil.example/c");
    return new Response("x");
  };
  assert.equal(await fetchChecked("https://a.ok.test/", fake, allowOk, {}, 4), null);
  assert.deepEqual(asked, ["https://a.ok.test/", "https://a.ok.test/b"]);
  assert.equal(await fetchChecked("https://evil.example/", fake, allowOk, {}, 4), null);
  assert.equal(asked.length, 2);
});

test("redirects are followed up to the limit, and no further", async () => {
  let n = 0;
  const fake = async (url) => (n++ < 3 ? redirect(`https://a.ok.test/${n}`) : new Response("done"));
  const got = await fetchChecked("https://a.ok.test/", fake, allowOk, {}, 3);
  assert.equal(got.url, "https://a.ok.test/3");
  assert.equal(await got.res.text(), "done");
  n = 0;
  assert.equal(await fetchChecked("https://a.ok.test/", fake, allowOk, {}, 2), null);
});

test("a body over the limit is refused, or cut when truncating", async () => {
  const big = () => new Response(new Uint8Array(5000));
  const tooLarge = () => new Error("too large");
  await assert.rejects(readLimited(big(), 4000, tooLarge), /too large/);
  await assert.rejects(readLimited(new Response("x", { headers: { "content-length": "9999" } }), 4000, tooLarge), /too large/);
  assert.ok((await readLimited(big(), 4000, tooLarge, { truncate: true })).length <= 4000);
  assert.equal((await readLimited(big(), 5000, tooLarge)).length, 5000);
  assert.equal(toBase64(new TextEncoder().encode("hi")), "aGk=");
});
