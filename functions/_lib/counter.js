// Counters that expire, for rate limits: hit() adds one and returns the new count, count() only reads it.
// Kept in a KV store when one is given (one count for the whole site). Otherwise in Cloudflare's cache of
// the data centre that answers (a visitor or editor stays on one), with this worker's own memory as a floor
// where the cache isn't available (pages.dev, tests). `name` keeps different counters apart.
const memory = new Map();

export function counters(name, kv = null) {
  if (kv) return {
    async count(key) { return Number(await kv.get(key)) || 0; },
    async hit(key, ttl) {
      const n = (Number(await kv.get(key)) || 0) + 1;
      await kv.put(key, String(n), { expirationTtl: Math.max(60, ttl) });
      return n;
    },
  };
  const cache = () => (typeof caches !== "undefined" ? caches.default : null);
  const req = (key) => new Request(`https://${name}.invalid/${encodeURIComponent(key)}`);
  const local = (key) => {
    const m = memory.get(`${name}:${key}`);
    return m && m.until > Date.now() ? m.n : 0;
  };
  const count = async (key) => {
    let n = local(key);
    const c = cache();
    if (c) try { n = Math.max(n, Number(await (await c.match(req(key)))?.text()) || 0); } catch {}
    return n;
  };
  return {
    count,
    async hit(key, ttl) {
      const n = (await count(key)) + 1;
      const now = Date.now();
      for (const [k, m] of memory) if (m.until <= now) memory.delete(k);
      memory.set(`${name}:${key}`, { n, until: now + ttl * 1000 });
      const c = cache();
      if (c) try { await c.put(req(key), new Response(String(n), { headers: { "Cache-Control": `max-age=${ttl}` } })); } catch {}
      return n;
    },
  };
}
