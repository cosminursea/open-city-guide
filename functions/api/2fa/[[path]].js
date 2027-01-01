// The editor's second sign-in step: passkey, authenticator app or backup code.
// How the pieces fit is described at the top of functions/_lib/2fa/flow.js.
//
//   GET  /api/2fa/login/       the step after GitHub, in the sign-in window
//   POST /api/2fa/login/<action>      what that screen asks, as JSON
//   POST /api/2fa/settings/<action>   what the editor's Security panel asks, as JSON
// There is deliberately no settings page: GET /api/2fa/settings/ is "Not found".
//
// Every answer about a person comes from the server's own records. The pages only show it.
import { renderSVG } from "uqr";
import {
  ISSUER, LOGIN_COOKIE, SESSION_COOKIE, LOGIN_TTL, SESSION_TTL, FRESH_FOR, MAX_TRIES, Problem,
  store, allowedOrigins, readCookie, setCookie, clearCookie, loadUser, saveUser, hasFactor, logEvent, addFail, lockedOut, revokeToken,
} from "../../_lib/2fa/flow.js";
import { randomId, b64url, randomBytes, newTotpSecret, otpauthUrl, checkTotp, makeBackupCodes, hashBackupCode, sameText } from "../../_lib/2fa/crypto.js";
import { ALGORITHMS, verifyRegistration, verifyAssertion } from "../../_lib/2fa/webauthn.js";
import { page } from "../../_lib/2fa/page.js";
import { json, sameSiteJson, readBody } from "../../_lib/http.js";

const CHALLENGE_TTL = 5 * 60 * 1000;
const MAX_BODY = 64 * 1024;

export async function onRequest({ request, env, params }) {
  const parts = [].concat(params.path ?? []).filter(Boolean);
  try {
    if (request.method === "GET" || request.method === "HEAD") {
      if (parts.length === 1 && parts[0] === "login") return page();
      return new Response("Not found", { status: 404 });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, POST" } });
    const [mode, ...rest] = parts;
    if (mode !== "login" && mode !== "settings") return json({ error: "Not found" }, 404);
    sameSiteJson(request);
    const body = await readBody(request, MAX_BODY);
    const ctx = await open(mode, request, env);
    return await act(ctx, rest.join("/"), body);
  } catch (err) {
    if (err instanceof Problem) return json({ error: err.message, ...(err.extra ?? {}) }, err.status, { cookies: err.cookies });
    console.error("2fa:", err?.stack ?? err);
    return json({ error: "Something went wrong. Close this window and try again." }, 500);
  }
}

// ---------------------------------------------------------------- Requests

// The sign-in in progress (login) or the finished one (settings), from its HttpOnly cookie.
async function open(mode, request, env) {
  const db = store(env);
  const cookie = mode === "login" ? LOGIN_COOKIE : SESSION_COOKIE;
  const id = readCookie(request, cookie);
  const gone = mode === "login"
    ? "This sign-in has expired. Close this window and sign in again from the editor."
    : "Your security session has ended. Sign out of the editor, sign in again, then open Security.";
  const ended = () => Object.assign(new Problem(gone, 401), { extra: { ended: true }, cookies: [clearCookie(cookie)] });
  if (!id || !/^[A-Za-z0-9_-]{43}$/.test(id)) throw ended();
  const key = `${mode === "login" ? "login" : "session"}:${id}`;
  const rec = await db.get(key);
  if (!rec) throw ended();
  const ttl = mode === "login" ? LOGIN_TTL : SESSION_TTL;
  const left = ttl - (Date.now() - rec.createdAt) / 1000;
  if (left <= 0) { await db.delete(key); throw ended(); }
  const user = await loadUser(db, rec.uid, rec.login);
  const url = new URL(request.url);
  return {
    mode, db, env, request, key, rec, user, cookie,
    origin: url.origin, rpId: url.hostname,
    save: () => db.put(key, rec, Math.max(60, ttl - (Date.now() - rec.createdAt) / 1000)),
  };
}

// ---------------------------------------------------------------- Actions

const fresh = (ctx) => ctx.mode === "settings" && Date.now() - (ctx.rec.verifiedAt ?? 0) < FRESH_FOR;
const backupLeft = (u) => u.backup?.hashes?.length ?? 0;

async function act(ctx, action, body) {
  const { user, mode } = ctx;
  switch (action) {
    case "state": return json(state(ctx));

    // Checking it's you
    case "passkey/options": {
      if (!user.passkeys.length) throw new Problem("No passkey is set up.");
      await notLocked(ctx);
      const challenge = await newChallenge(ctx, "get");
      return json({ publicKey: {
        challenge, rpId: ctx.rpId, timeout: 120000, userVerification: "required",
        allowCredentials: user.passkeys.map((p) => ({ type: "public-key", id: p.id, ...(p.transports?.length ? { transports: p.transports } : {}) })),
      } });
    }
    case "passkey/verify": {
      await notLocked(ctx);
      const challenge = await takeChallenge(ctx, "get");
      const cred = body.credential;
      const pk = user.passkeys.find((p) => typeof cred?.rawId === "string" && sameText(p.id, cred.rawId));
      if (!pk) return wrong(ctx, "That passkey isn't one of yours on this site.");
      try {
        pk.signCount = await verifyAssertion(cred, pk, { challenge, origin: ctx.origin, rpId: ctx.rpId });
      } catch (err) { return wrong(ctx, err.message); }
      pk.lastUsedAt = new Date().toISOString();
      return passed(ctx, `passkey “${pk.name}”`);
    }
    case "totp/verify": {
      if (!user.totp) throw new Problem("No authenticator app is set up.");
      await notLocked(ctx);
      const step = await checkTotp(user.totp.secret, body.code, user.totp.lastStep ?? -1);
      if (step === null) return wrong(ctx, "That code didn't work. Check your authenticator app and try the newest code.");
      user.totp.lastStep = step;
      return passed(ctx, "authenticator app");
    }
    case "backup/verify": {
      if (!backupLeft(user)) throw new Problem("No backup codes are left.");
      await notLocked(ctx);
      const hash = await hashBackupCode(user.backup.salt, body.code);
      const i = user.backup.hashes.findIndex((h) => sameText(h, hash));
      if (i < 0) return wrong(ctx, "That backup code didn't work. Each code works only once.");
      user.backup.hashes.splice(i, 1);
      return passed(ctx, "a backup code", { backupLeft: backupLeft(user) });
    }

    // Setting up a passkey or authenticator app
    case "passkey/create-options": {
      mayChange(ctx);
      const challenge = await newChallenge(ctx, "create");
      return json({ publicKey: {
        challenge, timeout: 180000, attestation: "none",
        rp: { name: `${ISSUER} editor`, id: ctx.rpId },
        user: { id: user.handle, name: user.login, displayName: `@${user.login}` },
        pubKeyCredParams: ALGORITHMS.map((alg) => ({ type: "public-key", alg })),
        authenticatorSelection: { residentKey: "preferred", requireResidentKey: false, userVerification: "required" },
        excludeCredentials: user.passkeys.map((p) => ({ type: "public-key", id: p.id })),
      } });
    }
    case "passkey/register": {
      mayChange(ctx);
      const challenge = await takeChallenge(ctx, "create");
      let pk;
      try { pk = await verifyRegistration(body.credential, { challenge, origin: ctx.origin, rpId: ctx.rpId }); } catch (err) { throw new Problem(err.message); }
      if (user.passkeys.some((p) => p.id === pk.id)) throw new Problem("That passkey is already set up.");
      if (user.passkeys.length >= 10) throw new Problem("You already have 10 passkeys. Remove one first.");
      const name = cleanName(body.name) || `Passkey ${user.passkeys.length + 1}`;
      user.passkeys.push({ ...pk, name, createdAt: new Date().toISOString(), lastUsedAt: null });
      return added(ctx, `passkey “${name}”`);
    }
    case "totp/setup": {
      mayChange(ctx);
      const secret = newTotpSecret();
      ctx.rec.totpDraft = { secret, at: Date.now() };
      await ctx.save();
      const uri = otpauthUrl(secret, user.login, ISSUER);
      const svg = renderSVG(uri, { border: 2, ecc: "M" });
      return json({ secret, uri, qr: `data:image/svg+xml;base64,${btoa(svg)}` });
    }
    case "totp/confirm": {
      mayChange(ctx);
      const draft = ctx.rec.totpDraft;
      if (!draft || Date.now() - draft.at > CHALLENGE_TTL * 2) throw new Problem("The setup took too long. Start again.");
      // Not counted as a wrong answer: guessing a code for a secret you were just shown gains nothing.
      const step = await checkTotp(draft.secret, body.code);
      if (step === null) throw new Problem(`That code didn't match. Check the app shows “${ISSUER}” and enter its newest code.`);
      delete ctx.rec.totpDraft;
      const replacing = !!user.totp;
      user.totp = { secret: draft.secret, createdAt: new Date().toISOString(), lastStep: step };
      return added(ctx, replacing ? "a new authenticator app (the old one no longer works)" : "authenticator app");
    }

    // Security page only
    case "passkey/remove": {
      if (mode !== "settings") break;
      mayChange(ctx);
      const pk = user.passkeys.find((p) => p.id === body.id);
      if (!pk) throw new Problem("That passkey is already gone.");
      if (user.passkeys.length === 1 && !user.totp) throw new Problem("This is your only way to sign in. Add another passkey or an authenticator app first.");
      user.passkeys = user.passkeys.filter((p) => p !== pk);
      logEvent(user, ctx.request, `Removed passkey “${pk.name}”`);
      await saveUser(ctx.db, user);
      return json({ ok: true, ...state(ctx) });
    }
    case "totp/remove": {
      if (mode !== "settings") break;
      mayChange(ctx);
      if (!user.totp) throw new Problem("No authenticator app is set up.");
      if (!user.passkeys.length) throw new Problem("This is your only way to sign in. Add a passkey first.");
      user.totp = null;
      logEvent(user, ctx.request, "Removed the authenticator app");
      await saveUser(ctx.db, user);
      return json({ ok: true, ...state(ctx) });
    }
    case "backup/renew": {
      if (mode !== "settings") break;
      mayChange(ctx);
      const { codes, stored } = await makeBackupCodes();
      user.backup = stored;
      logEvent(user, ctx.request, "Made new backup codes (the old ones no longer work)");
      await saveUser(ctx.db, user);
      return json({ ok: true, backupCodes: codes, ...state(ctx) });
    }
    case "signout": {
      if (mode !== "settings") break;
      await ctx.db.delete(ctx.key);
      return json({ ok: true }, 200, { cookies: [clearCookie(SESSION_COOKIE)] });
    }
  }
  return json({ error: "Not found" }, 404);
}

function state(ctx) {
  const { user, mode } = ctx;
  const methods = { passkey: user.passkeys.length > 0, totp: !!user.totp, backup: backupLeft(user) > 0 };
  if (mode === "login") return { login: user.login, setup: !hasFactor(user), methods, origins: allowedOrigins(ctx.env, ctx.origin) };
  return {
    login: user.login, fresh: fresh(ctx), methods,
    passkeys: user.passkeys.map((p) => ({ id: p.id, name: p.name, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt })),
    totp: user.totp ? { createdAt: user.totp.createdAt } : null,
    backupLeft: backupLeft(user), backupCreatedAt: user.backup?.createdAt ?? null,
    log: user.log ?? [],
  };
}

const cleanName = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);

// At sign-in, a first method can be set up only by someone with none (just signed in with GitHub).
// On the Security page, changes need a second step done in the last few minutes.
function mayChange(ctx) {
  if (ctx.mode === "login" ? hasFactor(ctx.user) : !fresh(ctx)) throw new Problem("Confirm it's you first.", 403);
}

async function newChallenge(ctx, kind) {
  const value = b64url(randomBytes(32));
  ctx.rec.challenge = { value, kind, at: Date.now() };
  await ctx.save();
  return value;
}

// Each challenge answers once.
async function takeChallenge(ctx, kind) {
  const c = ctx.rec.challenge;
  if (!c || c.kind !== kind || Date.now() - c.at > CHALLENGE_TTL) throw new Problem("That took too long. Try again.");
  delete ctx.rec.challenge;
  await ctx.save();
  return c.value;
}

async function notLocked(ctx) {
  if (await lockedOut(ctx.db, ctx.user.id)) throw new Problem("Too many wrong answers. Sign-in is locked for a while (up to a day). Try again later.", 429);
}

// A wrong answer. After MAX_TRIES on one sign-in, or too many for the person overall, the sign-in is
// thrown away, and at login the waiting GitHub token is revoked so it can never be handed out.
async function wrong(ctx, message) {
  ctx.rec.tries = (ctx.rec.tries ?? 0) + 1;
  const locked = await addFail(ctx.db, ctx.user.id);
  logEvent(ctx.user, ctx.request, ctx.mode === "login" ? "Wrong second step at sign-in" : "Wrong second step on the Security page");
  await saveUser(ctx.db, ctx.user);
  if (ctx.rec.tries >= MAX_TRIES || locked) {
    await ctx.db.delete(ctx.key);
    if (ctx.mode === "login") await revokeToken(ctx.env, ctx.rec.token);
    throw Object.assign(new Problem("Too many wrong answers. This sign-in was cancelled. Wait a while, then sign in again.", 429), { extra: { ended: true }, cookies: [clearCookie(ctx.cookie)] });
  }
  await ctx.save();
  throw Object.assign(new Problem(message), { extra: { triesLeft: MAX_TRIES - ctx.rec.tries } });
}

// The second step passed.
async function passed(ctx, how, extra = {}) {
  if (ctx.mode === "settings") {
    ctx.rec.verifiedAt = Date.now();
    await ctx.save();
    await saveUser(ctx.db, ctx.user);
    return json({ ok: true, ...extra, ...state(ctx) });
  }
  return finishLogin(ctx, `Signed in with ${how}`, extra);
}

// A method was set up. The first one also brings backup codes, shown once.
async function added(ctx, what) {
  const { user } = ctx;
  let backupCodes;
  if (!backupLeft(user)) {
    const made = await makeBackupCodes();
    user.backup = made.stored;
    backupCodes = made.codes;
  }
  if (ctx.mode === "login") return finishLogin(ctx, `Signed in for the first time and added ${what}`, backupCodes ? { backupCodes } : {});
  logEvent(user, ctx.request, `Added ${what}`);
  ctx.rec.verifiedAt = Date.now();
  await ctx.save();
  await saveUser(ctx.db, user);
  return json({ ok: true, ...(backupCodes ? { backupCodes } : {}), ...state(ctx) });
}

// Hands over the GitHub token (once) and opens a Security-page session.
async function finishLogin(ctx, event, extra) {
  const { db, rec, user } = ctx;
  logEvent(user, ctx.request, event);
  await saveUser(db, user);
  await db.delete(ctx.key);
  const sid = randomId();
  await db.put(`session:${sid}`, { uid: user.id, login: user.login, createdAt: Date.now(), verifiedAt: Date.now() }, SESSION_TTL);
  return json({ ok: true, token: rec.token, provider: "github", ...extra }, 200, { cookies: [clearCookie(LOGIN_COOKIE), setCookie(SESSION_COOKIE, sid, SESSION_TTL)] });
}
