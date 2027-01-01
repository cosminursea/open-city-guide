// Share images (Open Graph): one 1200×630 JPEG per shop, city guide, article and the home page,
// made at build time by src/pages/og/[...slug].jpg.ts. Pages without their own use the default.
import type { Shop } from "./content";

export const OG_W = 1200;
export const OG_H = 630;
export const OG_DEFAULT = "/og/default.jpg";
export const ogShop = (s: Shop) => `/og/shops/${s.data.city}/${s.id}.jpg`;
export const ogGuide = (id: string) => `/og/guides/${id}.jpg`;
export const ogEdit = (id: string) => `/og/edits/${id}.jpg`;
export const OG_HOME = "/og/home.jpg";
export const OG_ABOUT = "/og/about.jpg";

// What goes on a card: the big name, a line under it ("Paris — Le Marais"), an optional small
// label above, and the cover photo (a path as written in the content files) when there is one.
// image: a share image chosen in the editor (Share image on Home, About and Site settings). When
// set, it is used on its own, cropped to 1200×630, instead of the card.
export type OgCard = { name: string; line: string; label?: string; photo?: string | null; image?: string | null };
