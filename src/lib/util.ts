import { DAYS, DAY_LONG } from "../data/site";

import type { Shop } from "./content";
export type { Shop, Guide } from "./content";

// A shop's address uses its "Web address" when set, else its file name (which stays its id everywhere else).
export const shopSlug = (s: Shop) => s.data.slug ?? s.id;
export const shopUrl = (s: Shop) => `/${s.data.city}/${shopSlug(s)}/`;
// The cover photo (the first of the shop's photos) and who to credit on it: the photographer for older
// photos, the Instagram account for photos from a post.
const coverPhoto = (s: Shop) => s.data.photos[0] ?? null;
export const coverSrc = (s: Shop) => coverPhoto(s)?.image ?? null;
export const coverCredit = (s: Shop) => { const p = coverPhoto(s); return p ? p.credit ?? p.username ?? p.source : null; };
export const guideUrl = (id: string) => `/${id}/`;
export const addrN = (n: number) => `${n} ${n === 1 ? "address" : "addresses"}`;
export const cityHue = (c: string) => [...c].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);

// One day's hours as ranges: "10:00-13:00,14:00-19:00" → [["10:00","13:00"],["14:00","19:00"]], or null when closed.
export type Range = [string, string];
export const dayRanges = (v: string | null | undefined): Range[] | null =>
  v ? v.split(",").map((r) => r.split("-") as Range) : null;
// "10:00–13:00, 14:00–19:00"
export const rangesText = (r: Range[], sep = ", ") => r.map(([a, b]) => `${a}–${b}`).join(sep);
// Hours count as unknown when an editor says so, or when no day has any hours at all.
export const hoursKnown = (s: Shop) => !s.data.hoursUnknown && DAYS.some((d) => s.data.hours[d]);

// Hours as a 7-item array (Mon..Sun) of ranges or null, for the browser scripts; null overall when unknown.
export const hoursArray = (s: Shop) => (hoursKnown(s) ? DAYS.map((d) => dayRanges(s.data.hours[d])) : null);

export const addressesLink = (params: Record<string, string>) => {
  const q = new URLSearchParams(params).toString();
  return `/addresses/${q ? "?" + q : ""}`;
};

// schema.org opening hours, so search engines can show them.
// A lunch closure is two entries for the same day. Nothing at all when the hours are unknown.
export const openingHoursSpec = (s: Shop) =>
  !hoursKnown(s) ? [] : DAYS.flatMap((d, i) => (dayRanges(s.data.hours[d]) ?? []).map(([opens, closes]) => (
    { "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${DAY_LONG[i]}`, opens, closes }
  )));
