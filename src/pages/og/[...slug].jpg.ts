// Share images, one JPEG per page, written to dist/og/ at build time. See src/lib/og.ts.
import type { APIRoute } from "astro";
import { getAll } from "../../lib/content";
import { SITE, HOME, ABOUT, categoryLabel } from "../../lib/settings";
import { addrN, coverSrc } from "../../lib/util";
import { OG_DEFAULT, OG_HOME, OG_ABOUT, ogEdit, ogGuide, ogShop, type OgCard } from "../../lib/og";
import { renderOg } from "../../lib/og-render";

const slug = (p: string) => p.replace(/^\/og\//, "").replace(/\.jpg$/, "");

export async function getStaticPaths() {
  const { guides, shops, edits, guideById, shopById, cityShops, listedGuides } = await getAll();
  const listedN = listedGuides.reduce((a, g) => a + cityShops(g.id).length, 0);
  const featured = guideById[(HOME.blocks as { type?: string; city?: string }[]).find((b) => b.type === "featuredGuide")?.city ?? ""];
  const cards: [string, OgCard][] = [
    [OG_DEFAULT, { name: SITE.tagline || SITE.name, line: SITE.description || `${addrN(listedN)} in ${listedGuides.length} cities`, image: SITE.shareImage }],
    [OG_HOME, { name: SITE.tagline || SITE.name, line: `${addrN(listedN)} in ${listedGuides.length} cities`, photo: featured?.data.cover, image: HOME.shareImage }],
    [OG_ABOUT, { name: ABOUT.title, line: ABOUT.description || SITE.tagline || SITE.name, image: ABOUT.shareImage || SITE.shareImage }],
    ...guides.map((g): [string, OgCard] => [ogGuide(g.id), { label: "City guide", name: g.data.name, line: `${g.data.country} — ${addrN(cityShops(g.id).length)}`, photo: g.data.cover }]),
    ...shops.map((s): [string, OgCard] => [ogShop(s), {
      label: [categoryLabel(s.data.category), s.data.storeType === "brandStore" ? "Brand store" : s.data.storeType === "department" ? "Department store" : ""].filter(Boolean).join(" · "),
      name: s.data.name, line: `${guideById[s.data.city].data.name} — ${s.data.neighbourhood}`, photo: coverSrc(s),
    }]),
    ...edits.map((e): [string, OgCard] => {
      const cities = [...new Set(e.data.items.map((i) => guideById[shopById[i.shop].data.city].data.name))];
      return [ogEdit(e.id), { label: e.data.kicker, name: e.data.title, line: `${cities.slice(0, 2).join(", ")}${cities.length > 2 ? " and more" : ""} — ${addrN(e.data.items.length)}`, photo: e.data.cover }];
    }),
  ];
  return cards.map(([p, card]) => ({ params: { slug: slug(p) }, props: { card } }));
}

export const GET: APIRoute = async ({ props }) =>
  new Response(new Uint8Array(await renderOg((props as { card: OgCard }).card)), { headers: { "Content-Type": "image/jpeg" } });
