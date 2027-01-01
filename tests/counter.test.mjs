// Tests for the rate-limit counters (functions/_lib/counter.js), used by the forms and the photo rows.
// Run with: npm test.
import test from "node:test";
import assert from "node:assert/strict";
import { counters } from "../functions/_lib/counter.js";

test("a KV store keeps one count, with an expiry", async () => {
  const kv = new Map(), ttls = [];
  const c = counters("t-kv", { get: async (k) => kv.get(k) ?? null, put: async (k, v, o) => { kv.set(k, v); ttls.push(o.expirationTtl); } });
  assert.equal(await c.count("a"), 0);
  assert.equal(await c.hit("a", 10), 1);
  assert.equal(await c.hit("a", 600), 2);
  assert.equal(await c.count("a"), 2);
  assert.deepEqual(ttls, [60, 600]);
});

test("without KV the count is kept in the cache, and in memory when there is no cache", async () => {
  const mem = counters("t-mem");
  assert.equal(await mem.hit("a", 60), 1);
  assert.equal(await mem.hit("a", 60), 2);
  assert.equal(await counters("t-other").count("a"), 0, "names keep counters apart");

  const cached = new Map();
  globalThis.caches = { default: { match: async (r) => (cached.has(r.url) ? new Response(cached.get(r.url)) : undefined), put: async (r, res) => void cached.set(r.url, await res.text()) } };
  try {
    const c = counters("t-cache");
    assert.equal(await c.hit("b", 60), 1);
    cached.set([...cached.keys()][0], "7"); // another worker in the same data centre counted more
    assert.equal(await c.count("b"), 7);
    assert.equal(await c.hit("b", 60), 8);
  } finally { delete globalThis.caches; }
});
