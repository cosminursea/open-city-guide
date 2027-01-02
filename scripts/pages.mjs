// Prepares dist/ for GitHub Pages, which serves a project from a folder (/open-city-guide/) instead of the
// root of a domain. Every address in the built site that starts at the root gets the folder in front.
//
//   node scripts/pages.mjs /open-city-guide https://your-name.github.io
//
// GitHub Pages serves files only: the editor and the forms need Cloudflare (docs/deploy.md).
import fs from "node:fs";
import path from "node:path";

const [base, origin] = process.argv.slice(2);
if (!/^\/[\w.-]+$/.test(base ?? "") || !origin) {
  console.error("Usage: node scripts/pages.mjs /repository-name https://your-name.github.io");
  process.exit(1);
}
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const site = JSON.parse(fs.readFileSync("src/data/site.json", "utf8")).url.replace(/\/$/, "");
const name = base.slice(1);
const safeName = escapeRegExp(name);
// A path from the root: one slash (not two), and not already inside the folder.
const root = `\\/(?!\\/|${safeName}(?:\\/|["'\`?#]))`;
// Pages the site can link to, and folders its files live in.
const folders = fs.readdirSync("dist", { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).join("|");

const edit = {
  ".html": (s) => s
    .replace(new RegExp(`((?:href|src|action|poster|data-href)=")(${root})`, "g"), `$1${base}$2`)
    .replace(/(srcset=")([^"]*)"/g, (_, a, list) => `${a}${list.replace(new RegExp(`(^|,\\s*)(${root})`, "g"), `$1${base}$2`)}"`)
    // Addresses inside the page's own data, e.g. "url":"/paris/".
    .replace(new RegExp(`((?:"|&quot;):(?:"|&quot;))(\\/(?:(?:${folders})\\/|"|&quot;))`, "g"), `$1${base}$2`),
  ".js": (s) => s
    .replace(new RegExp(`(["'\`])(\\/(?:${folders})(?=[\\/?#"'\`]))`, "g"), `$1${base}$2`)
    // Vite's helper that loads a script's companions builds "/" + file.
    .replace(/return(["'`])\/\1\+/g, `return$1${base}/$1+`),
  ".css": (s) => s.replace(new RegExp(`(url\\(["']?)(${root})`, "g"), `$1${base}$2`),
};
edit[".xml"] = edit[".txt"] = (s) => s;

let count = 0;
for (const file of fs.readdirSync("dist", { recursive: true })) {
  const full = path.join("dist", file);
  const change = edit[path.extname(full)];
  if (!change || !fs.statSync(full).isFile() || file.startsWith("admin")) continue;
  const before = fs.readFileSync(full, "utf8");
  // Canonical links, the sitemap and share images point at this copy's real address.
  const after = change(before).replaceAll(site, origin + base);
  if (after !== before) { fs.writeFileSync(full, after); count++; }
}
// The editor can't sign anyone in without Cloudflare, so the demo leaves it out.
fs.rmSync("dist/admin", { recursive: true, force: true });
console.log(`${count} files adjusted for ${origin}${base}/`);
