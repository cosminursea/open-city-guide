// Makes the template yours: asks for a name, an address and a repository, and writes them everywhere they
// are needed. Run it once after copying the project; running it again just changes the answers.
//
//   npm run setup
//   npm run setup -- --name "My Guide" --url https://my.guide --repo me/my-guide --email hello@my.guide
//   npm run setup -- --empty      also removes the sample shops, guides, articles and pictures
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({ options: {
  name: { type: "string" }, url: { type: "string" }, repo: { type: "string" }, email: { type: "string" }, empty: { type: "boolean", default: false },
} });
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const write = (f, data) => fs.writeFileSync(f, JSON.stringify(data, null, 2) + "\n");
const fail = (message) => { console.error(message); process.exit(1); };

const site = read("src/data/site.json");
const asking = [args.name, args.url, args.repo].some((v) => v === undefined);
if (asking && !process.stdin.isTTY) fail('Give --name, --url and --repo, e.g. npm run setup -- --name "My Guide" --url https://my.guide --repo me/my-guide');
const rl = asking ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
const ask = async (given, question) => (given ?? (rl ? await rl.question(question) : "")).trim();

const name = (await ask(args.name, `Name of the guide (${site.name}): `)) || site.name;
const address = (await ask(args.url, "Public address, e.g. https://my.guide: ")) || site.url;
const repo = await ask(args.repo, "GitHub repository, e.g. me/my-guide: ");
const email = await ask(args.email, "Public contact email (optional): ");
rl?.close();

// Everything is checked before anything is written.
let url;
try { url = new URL(address); } catch { fail(`"${address}" isn't a web address. It should look like https://my.guide`); }
if (!/^https?:$/.test(url.protocol)) fail("The address must start with https://");
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) fail(`"${repo}" isn't a repository. It should look like me/my-guide`);
if (email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) fail(`"${email}" isn't an email address.`);
if (/[\r\n<>"]/.test(name)) fail('The name can\'t contain < > or ".');

const previous = site.name;
write("src/data/site.json", { ...site, name, url: url.origin, contact: email });

const forms = read("src/data/forms.json");
forms.from = `${name} <forms@${url.hostname.replace(/^www\./, "")}>`;
if (email) for (const form of Object.values(forms)) if (form && typeof form === "object") form.recipient = email;
write("src/data/forms.json", forms);

const config = "public/admin/config.yml";
if (fs.existsSync(config)) {
  fs.writeFileSync(config, fs.readFileSync(config, "utf8")
    .replace(/^(  repo: ).*$/m, () => `  repo: ${repo}`)
    .replace(/^(  base_url: ).*$/m, () => `  base_url: ${url.origin}`)
    .replace(/^site_url: .*$/m, () => `site_url: ${url.origin}`)
    .replace(/^display_url: .*$/m, () => `display_url: ${url.origin}`));
} else console.warn(`${config} not found (renamed?): set repo and base_url in it by hand.`);

if (args.empty) {
  for (const dir of ["src/content/shops", "src/content/guides", "src/content/edits"]) {
    for (const f of fs.readdirSync(dir)) if (f.endsWith(".json")) fs.unlinkSync(path.join(dir, f));
  }
  const uploads = "src/assets/images/uploads";
  for (const f of fs.readdirSync(uploads)) if (f.startsWith("sample-")) fs.unlinkSync(path.join(uploads, f));
  const home = read("src/data/home.json");
  for (const b of home.blocks) { if (b.type === "shops") b.shops = []; if (b.type === "featuredGuide") b.city = ""; }
  write("src/data/home.json", home);
  write("src/data/about.json", { ...read("src/data/about.json"), log: [] });
}

console.log(`
${previous === name ? name : `${previous} is now ${name}`}, at ${url.origin}.${args.empty ? "\nThe sample content is gone. Start with a city guide, then add shops to it." : ""}

Still to do:
  1. Tagline, description and footer: src/data/site.json, or Site settings in the editor.
  2. Read src/pages/privacy.astro and src/pages/terms.astro. They are starting points, not legal advice.
  3. Put it online: docs/deploy.md. In Cloudflare, set GITHUB_REPO to ${repo}.
`);
