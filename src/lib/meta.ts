// Dates for the date tags in <head> (src/layouts/Base.astro), which link previews and search engines read.
// Content files keep dates the way the editor writes them ("September 2026"); these turn them into ISO
// dates, the 1st of that month. Text that isn't a month, or a month still to come, gives null.
import type { Shop, Guide } from "./content";
import { MONTH_SHORT } from "../data/site";

// The day of the build: the date for pages made from all the content at once (home, lists, About).
export const BUILT = new Date().toISOString().slice(0, 10);

const MONTHS = MONTH_SHORT.map((m) => m.toLowerCase());
const monthDate = (v: string | null | undefined) => {
  const m = /^\s*([a-z]+)\.?\s+(\d{4})\s*$/i.exec(v ?? "");
  const i = m ? MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) : -1;
  if (!m || i < 0) return null;
  const iso = `${m[2]}-${String(i + 1).padStart(2, "0")}-01`;
  return iso <= BUILT ? iso : null;
};

// A guide: its "Updated" month. A shop: when it was last checked, else its city guide's month.
export const guideDate = (g: Guide | undefined) => monthDate(g?.data.updated);
export const shopDate = (s: Shop, g: Guide | undefined) => monthDate(s.data.lastVerified) ?? guideDate(g);
export const latest = (dates: (string | null)[]) => dates.filter((d): d is string => !!d).sort().at(-1) ?? null;
