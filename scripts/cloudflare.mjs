// Sets up everything the editor and the forms need in Cloudflare, once the site itself is connected to
// Cloudflare Pages (docs/deploy.md, step 2): the key-value store, the settings and the secrets.
//
//   npm run cloudflare
//
// It signs you in to Cloudflare in the browser, asks a few questions, and writes wrangler.jsonc. Commit that
// file: it holds no secrets. Secrets go straight from your keyboard to Cloudflare; this script never sees them.
// Safe to run again: what already exists is kept and reused.
import fs from "node:fs";
import readline from "node:readline/promises";
import { spawnSync } from "node:child_process";

const WRANGLER = ["--yes", "wrangler@4"];
const FILE = "wrangler.jsonc";
const fail = (message) => { console.error(`\n${message}`); process.exit(1); };
const show = (...args) => spawnSync("npx", [...WRANGLER, ...args], { stdio: "inherit", shell: process.platform === "win32" }).status === 0;
const json = (...args) => {
  const r = spawnSync("npx", [...WRANGLER, ...args], { encoding: "utf8", shell: process.platform === "win32" });
  const from = (r.stdout ?? "").indexOf("[");
  try { return JSON.parse(r.stdout.slice(from)); } catch { fail(`Cloudflare didn't answer as expected:\n${r.stdout}${r.stderr}`); }
};
const ask = async (question, fallback = "") => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`${question}${fallback ? ` (${fallback})` : ""}: `)).trim();
  rl.close();
  return answer || fallback;
};
const yes = async (question) => /^y/i.test(await ask(`${question} [y/N]`));

if (!process.stdin.isTTY) fail("Run this in a terminal: it asks a few questions.");
const site = JSON.parse(fs.readFileSync("src/data/site.json", "utf8"));
const repo = fs.readFileSync("public/admin/config.yml", "utf8").match(/^  repo: (\S+)/m)?.[1] ?? "";
if (!repo || repo.startsWith("YOUR-")) fail("Run npm run setup first, so your repository's name is known.");
let old = {};
try { old = JSON.parse(fs.readFileSync(FILE, "utf8").replace(/^\s*\/\/.*$/gm, "")); } catch {}

console.log("1. Signing in to Cloudflare");
if (!show("login")) fail("Sign-in to Cloudflare didn't finish.");

const project = await ask("\n2. Name of your Pages project", old.name ?? repo.split("/")[1].toLowerCase());
if (!/^[a-z0-9][a-z0-9-]*$/.test(project)) fail("A project name has lowercase letters, numbers and hyphens only.");
if (!json("pages", "project", "list", "--json").some((p) => Object.values(p).includes(project))) {
  fail(`There is no Pages project called "${project}" in this account. Connect the repository first: docs/deploy.md, step 2.`);
}

console.log("\n3. Storage for sign-ins and the forms' rate limit");
const store = (binding, title) => {
  const find = () => json("kv", "namespace", "list").find((n) => n.title === title)?.id;
  const id = old.kv_namespaces?.find((n) => n.binding === binding)?.id ?? find() ?? (show("kv", "namespace", "create", title) && find());
  if (!id) fail(`Couldn't create the "${title}" store.`);
  return { binding, id };
};
const kv = [store("EDITOR_AUTH", `${project}-editor-auth`), store("FORM_GUARD", `${project}-form-guard`)];

console.log(`
4. GitHub sign-in for the editor
   Open https://github.com/settings/applications/new and fill in:
     Application name            ${site.name} editor
     Homepage URL                ${site.url}
     Authorization callback URL  ${site.url}/api/callback
   Register it, then create a client secret. Keep the page open.
`);
const clientId = await ask("Client ID", old.vars?.GITHUB_CLIENT_ID);
if (!/^[\w.-]{10,60}$/.test(clientId)) fail("That doesn't look like a client ID.");
const users = await ask("GitHub usernames allowed in the editor, separated by commas", old.vars?.EDITOR_GITHUB_USERS ?? repo.split("/")[0]);

fs.writeFileSync(FILE, `// Cloudflare Pages settings, written by npm run cloudflare. Safe to commit: secrets are kept in Cloudflare.
// While this file exists, change these settings here rather than in the dashboard.
${JSON.stringify({
  name: project,
  pages_build_output_dir: "./dist",
  compatibility_date: old.compatibility_date ?? "2026-12-01",
  kv_namespaces: kv,
  vars: { ...old.vars, GITHUB_REPO: repo, GITHUB_CLIENT_ID: clientId, EDITOR_GITHUB_USERS: users },
}, null, 2)}
`);

const secret = (name) => show("pages", "secret", "put", name, "--project-name", project) || fail(`${name} wasn't saved. Run npm run cloudflare again.`);
console.log("\nPaste the client secret when asked. It isn't shown.");
secret("GITHUB_CLIENT_SECRET");
if (await yes("\n5. Send the forms by email through Resend? You need an API key from resend.com")) secret("RESEND_API_KEY");
if (await yes("\n6. Add the Turnstile spam check? You need a widget from the Cloudflare dashboard")) {
  const key = await ask("Site key");
  if (!/^[\w-]{10,60}$/.test(key)) fail("That doesn't look like a site key.");
  secret("TURNSTILE_SECRET_KEY");
  site.turnstileSiteKey = key;
  fs.writeFileSync("src/data/site.json", JSON.stringify(site, null, 2) + "\n");
}

console.log(`
Done. Publish the settings:

  git add wrangler.jsonc src/data/site.json
  git commit -m "Connect Cloudflare"
  git push

When the deploy finishes, open ${site.url}/admin/, sign in with GitHub and add a passkey.
`);
