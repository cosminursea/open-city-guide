// Dated exceptions to a shop's usual week, prepared at build time: the shop's own closures, its
// city's, and public holidays (src/lib/holidays.ts). The browser (src/scripts/hours.ts) decides
// which applies on a given day: shop, then city, then public holiday, then the usual hours.
import type { Guide, Shop } from "./content";
import { dayRanges, hoursKnown, type Range } from "./util";
import { holidaysFor } from "./holidays";

type Closure = Shop["data"]["closures"][number];
// [from, to, hours (null = closed), note]
export type Ex = [string, string, Range[] | null, string];

// From yesterday (a day of slack for time zones) to about seven months ahead; the site is rebuilt
// far more often than that, so the window moves on by itself.
const day = (offset: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
const AHEAD = 200;

export const closuresData = (list: Closure[]): Ex[] =>
  list.filter((c) => c.to >= day(-1)).map((c) => [c.from, c.to, dayRanges(c.hours), c.note ?? ""]);

// Per city: its closures (cx) and its public holidays (hol, as [date, name, 1 when shops close]).
export function holidayData(guides: Guide[]) {
  const from = day(-1), to = day(AHEAD);
  const cx: Record<string, Ex[]> = {}, hol: Record<string, [string, string, 0 | 1][]> = {};
  for (const g of guides) {
    const x = closuresData(g.data.closures);
    if (x.length) cx[g.id] = x;
    const h = holidaysFor(g.data.country, g.id, from).filter((d) => d.date <= to);
    if (h.length) hol[g.id] = h.map((d) => [d.date, d.name, d.closed ? 1 : 0]);
  }
  return { cx, hol };
}

// schema.org special opening hours, so search engines know about closures too: the shop's own,
// its city's, and the public holidays when shops close. A closed day is written as 00:00 to 00:00.
export function specialHoursSpec(shop: Shop, guide: Guide) {
  if (!hoursKnown(shop)) return [];
  const from = day(-1), to = day(AHEAD);
  const own = [...shop.data.closures, ...guide.data.closures].filter((c) => c.to >= from);
  const covered = (date: string) => own.some((c) => date >= c.from && date <= c.to);
  const hol = holidaysFor(guide.data.country, guide.id, from).filter((h) => h.closed && h.date <= to && !covered(h.date));
  const spec = (validFrom: string, validThrough: string, ranges: Range[] | null) =>
    (ranges ?? [["00:00", "00:00"] as Range]).map(([opens, closes]) => ({ "@type": "OpeningHoursSpecification", validFrom, validThrough, opens, closes }));
  return [
    ...own.flatMap((c) => spec(c.from, c.to, dayRanges(c.hours))),
    ...hol.flatMap((h) => spec(h.date, h.date, null)),
  ];
}
