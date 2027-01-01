// Opening-hours logic, shared by every page. Times are always the shop's local time.
// A day is a list of ranges (two for a lunch closure) or null when closed; the whole week is null
// when the hours are unknown. On top of the usual week come dated exceptions (src/lib/closures.ts):
// the shop's own closures, then its city's, then public holidays.
import { DAY_SHORT, DAY_LONG, MONTHS } from "../data/site";

export type Range = [string, string];
export type Day = Range[] | null;
type Hours = Day[] | null;
// [from, to, hours (null = closed), note], dates as YYYY-MM-DD
type Ex = [string, string, Day, string];
export type ShopHours = { tz: string; city: string; h: Hours; x?: Ex[] };
export type HoursData = {
  shops: Record<string, ShopHours>; cities: Record<string, string>; listed: string[];
  cx?: Record<string, Ex[]>; hol?: Record<string, [string, string, 0 | 1][]>;
};

const UNKNOWN = "Hours not confirmed, check before visiting";

let cache: HoursData | null = null;
export function readHours(): HoursData {
  if (cache) return cache;
  const el = document.getElementById("guide-hours");
  return (cache = el ? JSON.parse(el.textContent || "{}") : { shops: {}, cities: {}, listed: [] });
}
export const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
// First opening and last closing of a day, e.g. 10:00 and 19:00 for 10:00–13:00, 14:00–19:00.
export const opens = (d: Range[]) => d[0][0];
export const closes = (d: Range[]) => d[d.length - 1][1];
export const rangesText = (d: Range[]) => d.map(([a, b]) => `${a}–${b}`).join(", ");
// The earliest minute at or after `t` with at least `need` minutes before that range closes
// (so a visit isn't squeezed in just before lunch), or null.
export const visitAt = (d: Range[], t: number, need = 20) => {
  for (const [a, b] of d) { const s = Math.max(t, mins(a)); if (mins(b) - s >= need) return s; }
  return null;
};

// Building an Intl.DateTimeFormat is slow, and a page asks for the time once per shop card (hundreds
// on the addresses page), so each time zone keeps its formatter, and its answer for the current minute.
const fmts = new Map<string, Intl.DateTimeFormat>();
const nows = new Map<string, { at: number; v: { day: number; m: number; time: string; date: string } }>();
export function localNow(tz: string) {
  const at = Math.floor(Date.now() / 60000), hit = nows.get(tz);
  if (hit && hit.at === at) return hit.v;
  let f = fmts.get(tz);
  if (!f) fmts.set(tz, (f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })));
  const p = f.formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  const hh = Number(g("hour")) % 24;
  const v = { day: DAY_SHORT.indexOf(g("weekday").slice(0, 3)), m: hh * 60 + Number(g("minute")), time: `${String(hh).padStart(2, "0")}:${g("minute")}`, date: `${g("year")}-${g("month")}-${g("day")}` };
  nows.set(tz, { at, v });
  return v;
}

// Dates as YYYY-MM-DD: a few days on, and "25 August".
const addDays = (date: string, k: number) => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + k)).toISOString().slice(0, 10); };
export const dateText = (date: string) => `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

// What a shop does on one local date (weekday 0 = Monday). why: the reason when that differs from the
// usual week (a closure's note, or the holiday's name); maybe: a public holiday when some shops open
// and some don't, so the usual hours stand with a warning.
function dayOn(s: ShopHours, date: string, weekday: number): { h: Day; why?: string; maybe?: string } {
  if (!s.h) return { h: null };
  const D = readHours();
  const hit = (list?: Ex[]) => list?.find(([a, b]) => date >= a && date <= b);
  const ex = hit(s.x) ?? hit(D.cx?.[s.city]);
  if (ex) return { h: ex[2], why: ex[3] || undefined };
  const hol = D.hol?.[s.city]?.find(([d]) => d === date);
  if (hol) return hol[2] ? { h: null, why: hol[1] } : { h: s.h[weekday], maybe: hol[1] };
  return { h: s.h[weekday] };
}

// The coming seven days as a Mon..Sun week (today's weekday is today, the others the next ones), with
// the reasons, for the route planners: they pick a weekday, and get that date's real hours.
export function week(s: ShopHours) {
  const n = localNow(s.tz), h: Day[] = [], why: string[] = [];
  for (let k = 0; k < 7; k++) { const wd = (n.day + k) % 7, o = dayOn(s, addDays(n.date, k), wd); h[wd] = o.h; why[wd] = o.why ?? ""; }
  return { h, why };
}

export function status(s: ShopHours) {
  if (!s.h) return { open: false, unknown: true, text: UNKNOWN, short: "Hours unconfirmed" };
  const n = localNow(s.tz), on = dayOn(s, n.date, n.day), today = on.h ?? [];
  // "Open until 14:00 (Christmas Eve)", or a holiday warning after the usual line.
  const tag = on.why ? ` (${on.why})` : "", warn = on.maybe ? `. ${on.maybe}: hours may differ` : "";
  const i = today.findIndex(([a, b]) => n.m >= mins(a) && n.m < mins(b));
  if (i >= 0) {
    const next = today[i + 1];
    return { open: true, unknown: false, text: `Open until ${today[i][1]}${next ? `, then ${next[0]}–${next[1]}` : ""}${tag}${warn}`, short: "Open" };
  }
  const later = today.find(([a]) => n.m < mins(a));
  if (later) {
    const lunch = today.some(([, b]) => mins(b) <= n.m);
    return { open: false, unknown: false, text: `${lunch ? `Closed for lunch. Reopens at ${later[0]}` : `Opens at ${later[0]} today`}${tag}${warn}`, short: "Closed" };
  }
  // A summer break can run for weeks, so look well ahead; past a week the date is named.
  const head = on.why && !on.h?.length ? `Closed${tag}` : "Closed";
  for (let k = 1; k <= 60; k++) {
    const wd = (n.day + k) % 7, date = addDays(n.date, k), day = dayOn(s, date, wd).h;
    if (day) return { open: false, unknown: false, text: `${head}. Opens ${k === 1 ? "tomorrow" : k < 7 ? DAY_LONG[wd] : `${DAY_LONG[wd]} ${dateText(date)}`} at ${opens(day)}`, short: "Closed" };
  }
  return { open: false, unknown: false, text: head, short: "Closed" };
}
export const todayRange = (s: ShopHours) => { if (!s.h) return null; const n = localNow(s.tz), t = dayOn(s, n.date, n.day).h; return t ? rangesText(t) : null; };

// Exceptions in the coming weeks for one shop, merged into runs of days with the same hours and reason:
// [{ from, to, h, why }], the holiday warnings included (with maybe set). For the shop page.
export function upcoming(s: ShopHours, days = 60) {
  if (!s.h) return [];
  const n = localNow(s.tz), out: { from: string; to: string; h: Day; why: string; maybe: boolean }[] = [];
  for (let k = 0; k < days; k++) {
    const wd = (n.day + k) % 7, date = addDays(n.date, k), o = dayOn(s, date, wd);
    // A holiday on the shop's usual day off changes nothing.
    if (o.maybe && !o.h) continue;
    if (o.why === undefined && !o.maybe) {
      // A dated closure without a note that matches the usual hours isn't news; one that differs is.
      const ex = [s.x, readHours().cx?.[s.city]].some((l) => l?.some(([a, b]) => date >= a && date <= b));
      if (!ex || JSON.stringify(o.h) === JSON.stringify(s.h[wd])) continue;
    }
    const why = o.why ?? o.maybe ?? "", last = out[out.length - 1];
    // Closed on a day it is closed anyway: only worth keeping to carry a run on (a summer break over Sundays).
    if (!o.h && !s.h[wd]) { if (last && !last.h && last.why === why && addDays(last.to, 1) === date) last.to = date; continue; }
    if (last && last.why === why && !!o.maybe === last.maybe && JSON.stringify(last.h) === JSON.stringify(o.h) && addDays(last.to, 1) === date) last.to = date;
    else out.push({ from: date, to: date, h: o.h, why, maybe: !!o.maybe });
  }
  return out;
}
