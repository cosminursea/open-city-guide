// Photos in the editor's upload folder that nothing uses any more: no shop, guide, article or settings
// file mentions their file name. They pile up when a photo is replaced, or a shop is deleted.
//
//   npm run photos:unused            lists them, with the total size
//   npm run photos:unused -- --delete deletes them (they stay in git history, so any can be brought back)
//
// Before deleting, make sure nobody has unpublished changes open in the editor that use an old photo.
import { readdir, readFile, stat, unlink } from "node:fs/promises";
import { join } from "node:path";

const UPLOADS = "src/assets/images/uploads";
const SOURCES = ["src/content/shops", "src/content/guides", "src/content/edits", "src/data"];

let text = "";
for (const dir of SOURCES) {
  for (const f of await readdir(dir)) if (/\.(json|ts)$/.test(f)) text += await readFile(join(dir, f), "utf8");
}
const used = new Set(text.match(/[\w.-]+\.(?:jpe?g|png|webp|avif|svg)/gi) ?? []);

const unused = [];
let bytes = 0;
for (const f of (await readdir(UPLOADS)).sort()) {
  if (f.startsWith(".") || used.has(f)) continue;
  unused.push(f);
  bytes += (await stat(join(UPLOADS, f))).size;
}
const del = process.argv.includes("--delete");
for (const f of unused) {
  console.log(f);
  if (del) await unlink(join(UPLOADS, f));
}
console.error(`${unused.length} unused photos, ${(bytes / 1e6).toFixed(1)} MB${del ? ", deleted" : ""}.`);
