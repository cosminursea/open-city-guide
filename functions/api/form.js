// Receives every form on the site (newsletter, suggest an address, city desk, report a bug) and
// delivers it. Who gets it, the subject and any webhook are set in the editor (src/data/forms.json).
//
// Email goes out through Resend (https://resend.com). One-time setup:
//   1. Verify the sending domain in Resend and set its address in the editor ("Send from").
//   2. In Cloudflare Pages → Settings → Variables and Secrets, add a secret named RESEND_API_KEY.
// A webhook (Zapier, Make, Buttondown, Slack…) can be used instead of, or as well as, email.
//
// Spam and abuse protection, cheapest check first:
//   1. Same-site only: the post must come from one of our own pages (Origin header).
//   2. Honeypot: a hidden field people never see; bots that fill it get a happy answer and nothing is sent.
//   3. Rate limit per visitor: a few messages per 10 minutes and per day (IP addresses are hashed, never stored).
//   4. Cloudflare Turnstile: a privacy-friendly "are you human" check, invisible for most visitors.
//      Turned on by the TURNSTILE_SECRET_KEY secret (and PUBLIC_TURNSTILE_SITE_KEY at build, see README).
//   5. Content checks: link-stuffed or markup-laden messages and exact repeats are quietly dropped.
// Counters live in the FORM_GUARD KV namespace when it is bound (shared worldwide), otherwise in
// Cloudflare's cache of the data centre that answers (still useful, less strict).
import forms from "../../src/data/forms.json";
import { counters } from "../_lib/counter.js";

const FIELDS = {
  newsletter: { email: "Email" },
  suggest: { shop: "Shop name and city", why: "Why it deserves a place", email: "Email" },
  desk: { name: "Name", city: "City and what they do", email: "Email", message: "Message" },
  bug: { what: "What happened", email: "Email", page: "Page", agent: "Browser" },
};
const REQUIRED = { newsletter: ["email"], suggest: ["shop"], desk: ["name", "city", "email"], bug: ["what"] };
const MAX_FILE = 5 * 1024 * 1024;
// Pictures people actually take, plus PDF and plain text. No SVG or HTML: those can carry scripts.
const FILE_TYPES = /^(image\/(jpeg|png|gif|webp|heic|heif)|application\/pdf|text\/plain)$/;
const EXT = { jpeg: "jpg", plain: "txt" };
const MAX_BODY = MAX_FILE + 256 * 1024;
// One plain address: no spaces, commas, quotes or angle brackets that could add a second recipient.
const EMAIL = /^[^\s@,;:<>()[\]"'\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
// Per visitor (hashed IP): [max posts, window in seconds].
const LIMITS = [[5, 10 * 60], [20, 24 * 60 * 60]];
// More links than this in one message is spam, not a suggestion or a bug report.
const MAX_LINKS = { newsletter: 0, suggest: 2, desk: 2, bug: 3 };
const LINK = /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]/gi;
const MARKUP = /<\s*a\s+href|\[\s*url\s*=|\[\s*link\s*=|\[\/url\]/i;
// Control characters other than tab and newline have no place in a message.
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function onRequestPost({ request, env }) {
  const wantsJson = (request.headers.get("accept") || "").includes("application/json");
  const done = (ok, status, error) => wantsJson
    ? json(ok ? { ok: true } : { ok: false, error }, status)
    : ok ? new Response(null, { status: 303, headers: { Location: "/thanks/" } }) : new Response(error, { status });

  // Only our own pages may post here: another site cannot make visitors' browsers fill our inbox.
  // Every current browser sends Origin with a form post, so a post without one is a script.
  const url = new URL(request.url);
  const origin = request.headers.get("origin"), site = request.headers.get("sec-fetch-site");
  if (origin !== url.origin || (site && site !== "same-origin")) return done(false, 403, "Forbidden");
  // Refuse oversized bodies before reading them.
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) return done(false, 413, "That is too large.");
  if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(request.headers.get("content-type") || "")) return done(false, 415, "Unsupported content type");

  let data;
  try { data = await request.formData(); } catch { return done(false, 400, "Bad request"); }
  // Bots fill the hidden field; they get a happy answer and nothing is sent.
  if (String(data.get("bot-field") || "")) return done(true, 200);

  // Own keys only, so "constructor" or "__proto__" can't pose as a form.
  const kind = String(data.get("form") || "");
  if (!Object.hasOwn(FIELDS, kind) || !Object.hasOwn(forms, kind) || typeof forms[kind] !== "object") return done(false, 400, "Unknown form");
  const cfg = forms[kind], fields = FIELDS[kind];

  const store = counters("form-guard", env.FORM_GUARD);
  const visitor = await sha256(request.headers.get("cf-connecting-ip") || "unknown");
  for (const [max, secs] of LIMITS) {
    const n = await store.hit(`rl:${secs}:${visitor}:${Math.floor(Date.now() / 1000 / secs)}`, secs);
    if (n > max) return done(false, 429, "You've sent a lot of messages in a short time. Please try again later.");
  }

  if (env.TURNSTILE_SECRET_KEY) {
    const check = await turnstile(env.TURNSTILE_SECRET_KEY, String(data.get("cf-turnstile-response") || ""), request.headers.get("cf-connecting-ip"), kind, url.hostname);
    if (!check) return done(false, 403, "We couldn't confirm you're not a robot. Please make sure JavaScript is on, then try again.");
  }

  const clean = (k) => String(data.get(k) || "").replace(CONTROL, "").replace(/\r\n?/g, "\n").trim().slice(0, k === "agent" ? 300 : k === "page" ? 500 : k === "why" ? 3000 : 4000);
  const values = Object.fromEntries(Object.keys(fields).map((k) => [k, clean(k)]));
  // Single-line fields stay on one line.
  for (const k of ["shop", "name", "city", "email", "page", "agent"]) if (values[k]) values[k] = values[k].replace(/\s+/g, " ");
  // The page of a bug report is filled in by our own script: only an address on this site is kept.
  if (values.page) { try { if (new URL(values.page).origin !== url.origin) values.page = ""; } catch { values.page = ""; } }
  if (REQUIRED[kind].some((k) => !values[k])) return done(false, 400, "Please fill in the required fields.");
  if (values.email && (!EMAIL.test(values.email) || values.email.length > 254)) return done(false, 400, "That email address doesn't look right.");

  // Spam gets the same happy answer as a real message, so there is nothing to learn from trying.
  const free = Object.entries(values).filter(([k]) => k !== "page" && k !== "agent" && k !== "email").map(([, v]) => v).join("\n");
  if ((free.match(LINK) || []).length > MAX_LINKS[kind] || MARKUP.test(free)) return done(true, 200);
  // The same message twice in a day is delivered once.
  const dup = `dup:${await sha256(kind + "\n" + free + "\n" + values.email)}`;
  if (await store.count(dup)) return done(true, 200);

  // Bug reports may carry one optional screenshot or file.
  let file = null;
  const upload = kind === "bug" ? data.get("file") : null;
  if (upload && typeof upload === "object" && upload.size > 0) {
    if (upload.size > MAX_FILE) return done(false, 400, "That file is too large. Please keep it under 5 MB.");
    if (!FILE_TYPES.test((upload.type || "").toLowerCase())) return done(false, 400, "Please attach an image, a PDF or a text file.");
    const bytes = new Uint8Array(await upload.arrayBuffer());
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    // The name's ending follows the declared type, so a page or program can't arrive named as one.
    const type = upload.type.toLowerCase(), ext = EXT[type.split("/")[1]] || type.split("/")[1];
    const base = String(upload.name || "attachment").replace(/\.[^.]*$/, "").replace(/[^\w\- ]/g, "_").slice(0, 90) || "attachment";
    file = { filename: `${base}.${ext}`, content: btoa(bin) };
  }

  const subject = cfg.subject || "Message from the site";
  const text = Object.entries(fields).filter(([k]) => values[k]).map(([k, label]) => `${label}:\n${values[k]}`).join("\n\n") + (file ? `\n\nAttachment: ${file.filename}` : "");
  let delivered = false;

  if (cfg.recipient && env.RESEND_API_KEY) {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: forms.from, to: [cfg.recipient], subject, text, ...(values.email ? { reply_to: values.email } : {}), ...(file ? { attachments: [file] } : {}) }),
      });
      delivered ||= r.ok;
      // Visible in Cloudflare → Pages project → Functions → Real-time logs.
      if (!r.ok) console.error(`Resend refused the "${kind}" form (${r.status}): ${(await r.text()).slice(0, 500)}`);
    } catch (err) { console.error(`Resend could not be reached for the "${kind}" form: ${err}`); }
  } else if (!env.RESEND_API_KEY) console.error("RESEND_API_KEY is not set for this environment (add it, then redeploy).");
  else console.error(`No recipient set for the "${kind}" form (Site settings → Forms and email).`);
  if (/^https:\/\//.test(cfg.webhook || "")) {
    try {
      const r = await fetch(cfg.webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ form: kind, subject, ...values, ...(file ? { attachment: file.filename, note: "File sent by email only" } : {}), submittedAt: new Date().toISOString() }) });
      delivered ||= r.ok;
    } catch {}
  }
  if (delivered) await store.hit(dup, 24 * 60 * 60);
  return delivered ? done(true, 200) : done(false, 502, "We couldn't send that just now. Please try again later.");
}

// Asks Cloudflare whether the Turnstile token is genuine, unused, and was issued on this site for this form.
async function turnstile(secret, token, ip, action, hostname) {
  if (!token || token.length > 2048) return false;
  try {
    const body = new FormData();
    body.set("secret", secret); body.set("response", token);
    if (ip) body.set("remoteip", ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const j = await r.json();
    return j.success === true && j.action === action && j.hostname === hostname;
  } catch { return false; }
}

async function sha256(text) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(d.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

