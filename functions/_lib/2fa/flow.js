// The editor's second sign-in step, server side.
//
// How it fits together:
//   1. /api/auth sends the editor to GitHub; GitHub returns to /api/callback with a code.
//   2. /api/callback swaps the code for a GitHub token, checks who it belongs to and that they may
//      push to the repo, then hands the token to startLogin() below instead of to the editor.
//      The token waits in the EDITOR_AUTH store for at most 10 minutes, tied to an HttpOnly cookie.
//   3. The sign-in window moves on to /api/2fa/login/, where the person proves it's them with a
//      passkey, an authenticator-app code or a backup code (or sets one up, the very first time).
//   4. Only then does the server give the token to the window, which passes it to the editor.
// Without step 3 there is no token, so the editor can't be opened, whatever happens in the browser.
//
// Everything is kept in one Workers KV namespace bound as EDITOR_AUTH (see the README):
//   user:<GitHub id>    passkeys, authenticator-app secret, hashed backup codes, recent activity
//   login:<random>      a sign-in waiting for its second step (10 minutes)
//   session:<random>    a finished sign-in, used by the Security page (12 hours)
//   fails:<GitHub id>:… wrong answers, to lock out guessing (per 15 minutes and per day)
import { randomId, b64url, randomBytes } from "./crypto.js";
import { SITE_NAME } from "../site.js";

export const ISSUER = SITE_NAME;
export const LOGIN_COOKIE = "__Secure-guide_2fa_login";
export const SESSION_COOKIE = "__Secure-guide_2fa_session";
const COOKIE_PATH = "/api/2fa";
export const LOGIN_TTL = 10 * 60;
export const SESSION_TTL = 12 * 60 * 60;
// Adding or removing a sign-in method needs a second step done within this long.
export const FRESH_FOR = 10 * 60 * 1000;
// Wrong answers: per sign-in attempt before it is thrown away, and per person per window before a lock.
export const MAX_TRIES = 5;
const MAX_FAILS = 10;
const FAIL_WINDOW = 15 * 60;
const MAX_FAILS_DAY = 20;
const LOG_LENGTH = 20;

export class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function store(env) {
  const kv = env.EDITOR_AUTH;
  if (!kv || typeof kv.get !== "function") throw new Problem("Two-step sign-in isn't set up: the EDITOR_AUTH store is missing in the Cloudflare Pages project. Run npm run cloudflare, or see docs/editor.md.", 503);
  return {
    async get(key) { const v = await kv.get(key); return v ? JSON.parse(v) : null; },
    put: (key, value, ttl) => kv.put(key, JSON.stringify(value), ttl ? { expirationTtl: Math.max(60, Math.ceil(ttl)) } : undefined),
    delete: (key) => kv.delete(key),
  };
}

// ---------------------------------------------------------------- Cookies

export function readCookie(request, name) {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

export const setCookie = (name, value, maxAge) =>
  `${name}=${value}; Path=${COOKIE_PATH}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
export const clearCookie = (name) => setCookie(name, "", 0);

// ---------------------------------------------------------------- People

function emptyUser(id, login) {
  return { id, login, handle: b64url(randomBytes(16)), passkeys: [], totp: null, backup: null, log: [] };
}

export async function loadUser(db, id, login) {
  const u = (await db.get(`user:${id}`)) ?? emptyUser(id, login);
  if (login) u.login = login;
  return u;
}

export const saveUser = (db, user) => db.put(`user:${user.id}`, { ...user, updatedAt: new Date().toISOString() });

export const hasFactor = (u) => u.passkeys.length > 0 || !!u.totp;

export function logEvent(user, request, what) {
  const cf = request.cf ?? {};
  user.log = [{ at: new Date().toISOString(), what, where: [cf.city, cf.country].filter(Boolean).join(", ") }, ...(user.log ?? [])].slice(0, LOG_LENGTH);
}

// Wrong answers allowed per person: [how many, per how many seconds]. Past either, they're locked out
// until that window ends. With 6-digit codes that keeps a day's guessing well under a 1-in-10,000 chance.
const FAIL_LIMITS = [[MAX_FAILS, FAIL_WINDOW], [MAX_FAILS_DAY, 24 * 60 * 60]];
const failKey = (id, secs) => `fails:${id}:${secs}:${Math.floor(Date.now() / 1000 / secs)}`;

// Counts a wrong answer for one person. Returns true once they are locked out.
export async function addFail(db, id) {
  let locked = false;
  for (const [max, secs] of FAIL_LIMITS) {
    const n = ((await db.get(failKey(id, secs))) ?? 0) + 1;
    await db.put(failKey(id, secs), n, secs * 2);
    if (n >= max) locked = true;
  }
  return locked;
}

export async function lockedOut(db, id) {
  for (const [max, secs] of FAIL_LIMITS) if (((await db.get(failKey(id, secs))) ?? 0) >= max) return true;
  return false;
}

// The editor windows the sign-in window may hand the token to: this site, plus ALLOWED_ORIGINS if set.
export function allowedOrigins(env, origin) {
  return [origin, ...(env.ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean)];
}

// ---------------------------------------------------------------- GitHub

const github = (path, token, init = {}) => fetch(`https://api.github.com${path}`, {
  ...init,
  headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "User-Agent": "open-city-guide-cms-auth", "X-GitHub-Api-Version": "2022-11-28", ...(init.headers ?? {}) },
});

// Who the token belongs to, and whether they may sign in to the editor at all.
export async function checkGitHubUser(env, token) {
  const me = await github("/user", token);
  if (!me.ok) throw new Problem(`GitHub didn't say who you are (${me.status}). Close this window and try again.`, 502);
  const { id, login } = await me.json();
  if (!Number.isInteger(id) || typeof login !== "string") throw new Problem("GitHub didn't say who you are. Close this window and try again.", 502);

  const allowed = (env.EDITOR_GITHUB_USERS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.length && !allowed.includes(login.toLowerCase())) throw new Problem(`The GitHub account @${login} isn't allowed to use this editor.`, 403);

  const repo = (env.GITHUB_REPO ?? "").trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Problem("GITHUB_REPO is not set in the Cloudflare Pages project. Set it to your repository, e.g. your-name/your-guide.", 503);
  const r = await github(`/repos/${repo}`, token);
  const perms = r.ok ? (await r.json()).permissions ?? {} : {};
  if (!perms.push && !perms.admin) throw new Problem(`The GitHub account @${login} can't make changes to ${repo}, so it can't use this editor.`, 403);
  return { id: String(id), login };
}

// Makes the token useless at GitHub, for a sign-in that was abandoned after wrong answers. Best effort.
export async function revokeToken(env, token) {
  if (!token || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return;
  try {
    await fetch(`https://api.github.com/applications/${env.GITHUB_CLIENT_ID}/token`, {
      method: "DELETE",
      headers: { Accept: "application/vnd.github+json", Authorization: `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`, "User-Agent": "open-city-guide-cms-auth", "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: token }),
    });
  } catch {}
}

// ---------------------------------------------------------------- Step 2 of the GitHub sign-in

// Called by /api/callback with a fresh GitHub token. Keeps the token on the server and sends the
// sign-in window to the second step.
export async function startLogin(env, request, token) {
  const db = store(env);
  let who;
  try { who = await checkGitHubUser(env, token); } catch (err) { await revokeToken(env, token); throw err; }
  if (await lockedOut(db, who.id)) { await revokeToken(env, token); throw new Problem("Too many wrong codes. Sign-in is locked for a while (up to a day). Try again later.", 429); }
  const id = randomId();
  await db.put(`login:${id}`, { token, uid: who.id, login: who.login, tries: 0, createdAt: Date.now() }, LOGIN_TTL);
  return new Response(null, {
    status: 303,
    headers: { Location: `${COOKIE_PATH}/login/`, "Set-Cookie": setCookie(LOGIN_COOKIE, id, LOGIN_TTL), "Cache-Control": "no-store" },
  });
}
