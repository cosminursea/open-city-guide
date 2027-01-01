// Which shops still need photos, as a CSV to open in a spreadsheet: one row per shop with how many
// photos it has, its website and its Instagram, so adding Instagram posts can be worked through as a list.
// A shop page shows two photos side by side, so fewer than two counts as missing.
//
//   npm run photos:missing > missing-photos.csv
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const SHOPS = "src/content/shops";
const WANTED = 2;
const cell = (v) => (/[",\n]/.test(v ?? "") ? `"${String(v).replace(/"/g, '""')}"` : v ?? "");

const rows = [];
for (const f of (await readdir(SHOPS)).filter((f) => f.endsWith(".json")).sort()) {
  const d = JSON.parse(await readFile(join(SHOPS, f), "utf8"));
  if (d.published === false) continue;
  const have = Array.isArray(d.photos) ? d.photos.filter((p) => p?.image).length : 0;
  if (have >= WANTED) continue;
  const ig = d.instagram ? `https://www.instagram.com/${d.instagram.replace(/^@|^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "")}/` : "";
  rows.push([f.slice(0, -5), d.name, d.city, String(have), d.website ?? "", ig]);
}
rows.sort((a, b) => a[2].localeCompare(b[2]) || a[1].localeCompare(b[1]));

console.log(["shop", "name", "city", "photos", "website", "instagram"].join(","));
for (const r of rows) console.log(r.map(cell).join(","));
console.error(`${rows.length} published shops have fewer than ${WANTED} photos.`);
