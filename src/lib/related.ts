// "Also in" recommendations for a shop page.
// 1. Other branches of the same shop (same website, or a name that starts the same way), in any city.
// 2. The rest of the city, ranked by what they share: categories, features, price, and how close they are.
import type { Shop } from "./content";

const host = (s: Shop) => {
  if (!s.data.website) return null;
  try { return new URL(s.data.website).hostname.replace(/^www\./, "").toLowerCase(); } catch { return null; }
};
// A shop's name without what marks the branch: "Papier Peint #2" and "Papier – Soho" become "Papier Peint" and "Papier".
const baseName = (s: Shop) => s.data.name.replace(/\s[–—-]\s.*$|\s*#.*$/, "").trim().split(/\s+/);
const words = (s: Shop) => baseName(s).map((w) => w.toLowerCase());

// Straight-line distance in km.
function km(a: Shop, b: Shop) {
  const r = Math.PI / 180, dLat = (b.data.lat - a.data.lat) * r, dLng = (b.data.lng - a.data.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.data.lat * r) * Math.cos(b.data.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

const sameBrand = (a: Shop, b: Shop) => {
  const ha = host(a);
  if (ha && ha === host(b)) return true;
  // Names like "Papier Peint" / "Papier Peint #2" or "Lantern" / "Lantern Malmö": the shorter one opens the longer one.
  const [x, y] = [words(a), words(b)].sort((p, q) => p.length - q.length);
  return x.join(" ").length >= 4 && x.every((w, i) => y[i] === w);
};

// The shared part of the branch names, e.g. "Corner Books" or "L'Atelier".
function brandName(shop: Shop, branches: Shop[]) {
  const all = [shop, ...branches].map(baseName);
  const common: string[] = [];
  for (let i = 0; all.every((w) => w[i] && w[i].toLowerCase() === all[0][i].toLowerCase()); i++) common.push(all[0][i]);
  return common.join(" ") || shop.data.name;
}

export function related(shop: Shop, shops: Shop[], n = 4) {
  const others = shops.filter((s) => s.id !== shop.id);
  const branches = others.filter((s) => sameBrand(shop, s))
    .sort((a, b) => Number(b.data.city === shop.data.city) - Number(a.data.city === shop.data.city) || km(shop, a) - km(shop, b));
  const isBranch = new Set(branches.map((s) => s.id));
  const d = shop.data, cats = new Set([d.category, ...d.categories]);
  const score = (s: Shop) => {
    const o = s.data, dist = km(shop, s);
    let v = 0;
    if (o.category === d.category) v += 3;
    v += 2 * [...new Set([o.category, ...o.categories])].filter((c) => cats.has(c)).length;
    v += o.features.filter((f) => d.features.includes(f)).length;
    v -= Math.abs(o.price - d.price) * 0.75;
    if (o.neighbourhood === d.neighbourhood) v += 1.5;
    v += dist < 0.8 ? 2 : dist < 2 ? 1 : dist > 5 ? -1 : 0;
    return v;
  };
  const nearby = others.filter((s) => s.data.city === d.city && !isBranch.has(s.id))
    .map((s) => ({ s, v: score(s) }))
    .sort((a, b) => b.v - a.v || a.s.data.order - b.s.data.order || a.s.data.name.localeCompare(b.s.data.name))
    // One branch per brand, so a chain with several addresses doesn't fill the row.
    .reduce<Shop[]>((out, { s }) => (out.length < n && !out.some((o) => sameBrand(o, s)) ? [...out, s] : out), []);
  return { branches, brand: branches.length ? brandName(shop, branches) : null, nearby };
}
