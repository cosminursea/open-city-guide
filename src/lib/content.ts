// One place to fetch content. Only published items are returned, shops only appear when
// their city guide exists and is published, and references to missing shops are dropped,
// so deleting or hiding something in the editor never breaks another page.
import { getCollection, type CollectionEntry } from "astro:content";
import { SITE, CHOICE } from "./settings";

export type Shop = CollectionEntry<"shops">;
export type Guide = CollectionEntry<"guides">;
export type Edit = CollectionEntry<"edits">;

const byOrder = (a: { data: { order: number } }, b: { data: { order: number } }) => a.data.order - b.data.order;

export async function getGuides(): Promise<Guide[]> {
  return (await getCollection("guides", (g) => g.data.published)).sort((a, b) => byOrder(a, b) || a.data.name.localeCompare(b.data.name));
}
// How "cool" a shop looks when nobody has ranked it by hand: independents over brand and department
// stores, then the shops with the most to show (photos, a story, things to look for, features).
function coolness(s: Shop) {
  const d = s.data, photos = Math.min(d.photos.length, 3);
  let v = photos * 1.5 + Math.min(d.features.length, 3) * 0.5 + Math.min(d.lookFor.length, 3) * 0.5;
  v += d.storeType === "independent" ? 4 : d.storeType === "department" ? -2 : -3;
  if (d.description) v += 1;
  if (d.why) v += 1;
  if (d.tip) v += 0.5;
  if (d.instagram) v += 0.5;
  return v;
}

// The site-wide order ("Editors' order"): 1. the Editors' choices list, in the order set there;
// 2. shops given an explicit "Order in lists" number; 3. everything else, coolest first.
function rankShops(shops: Shop[]): Shop[] {
  const chosen = new Map(CHOICE.addresses.map((id, i) => [id, i]));
  const tier = (s: Shop) => (chosen.has(s.id) ? 0 : s.data.order < 999 ? 1 : 2);
  return [...shops].sort((a, b) => {
    const ta = tier(a), tb = tier(b);
    if (ta !== tb) return ta - tb;
    if (ta === 0) return chosen.get(a.id)! - chosen.get(b.id)!;
    if (ta === 1) return a.data.order - b.data.order || a.data.name.localeCompare(b.data.name);
    return coolness(b) - coolness(a) || a.data.name.localeCompare(b.data.name);
  });
}

export async function getShops(): Promise<Shop[]> {
  const cities = new Set((await getGuides()).map((g) => g.id));
  return rankShops(await getCollection("shops", (s) => s.data.published && cities.has(s.data.city)));
}
export async function getEdits(): Promise<Edit[]> {
  const shops = new Set((await getShops()).map((s) => s.id));
  return (await getCollection("edits", (e) => e.data.published))
    .map((e) => ({ ...e, data: { ...e.data, items: e.data.items.filter((i) => shops.has(i.shop)) } }))
    .filter((e) => e.data.items.length > 0)
    .sort(byOrder);
}
// A city is listed (on the home page, the Guides page, search suggestions and the sitemap) once it
// has enough addresses, or when an editor ticks "Publish anyway". Unlisted cities still build, so
// direct links work, but they are marked noindex.
const isListed = (g: Guide, count: number) => g.data.forcePublish || count >= SITE.minAddressesToPublish;

export async function getAll() {
  const [guides, shops, edits] = await Promise.all([getGuides(), getShops(), getEdits()]);
  const shopById = Object.fromEntries(shops.map((s) => [s.id, s]));
  const guideById = Object.fromEntries(guides.map((g) => [g.id, g]));
  const cityShops = (c: string) => shops.filter((s) => s.data.city === c);
  const listed = new Set(guides.filter((g) => isListed(g, cityShops(g.id).length)).map((g) => g.id));
  const listedGuides = guides.filter((g) => listed.has(g.id));
  // Position of each shop in the Editors' order (0 = first).
  const rankOf = Object.fromEntries(shops.map((s, i) => [s.id, i]));
  return { guides, shops, edits, shopById, guideById, cityShops, listed, listedGuides, rankOf };
}
