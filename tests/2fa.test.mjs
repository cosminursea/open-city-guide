// Tests for the editor's second sign-in step. Run with: npm test
// Covers the parts where a mistake would let someone in: codes, backup codes, passkey checks and
// the server's rules (no token without a second step, lockout, one-time codes and challenges).
import test from "node:test";
import assert from "node:assert/strict";
import { totpAt, checkTotp, base32, fromBase32, utf8, makeBackupCodes, hashBackupCode, b64url, fromB64url, sha256, concat } from "../functions/_lib/2fa/crypto.js";
import { decodeCbor, verifyRegistration, verifyAssertion } from "../functions/_lib/2fa/webauthn.js";
import { onRequest as twoFactor } from "../functions/api/2fa/[[path]].js";
import { startLogin, LOGIN_COOKIE, SESSION_COOKIE } from "../functions/_lib/2fa/flow.js";

// ---------------------------------------------------------------- Codes

test("TOTP matches the RFC 6238 test vectors", async () => {
  const secret = base32(utf8("12345678901234567890"));
  // RFC 6238 appendix B, SHA-1, last 6 of the 8 digits.
  for (const [t, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [2000000000, "279037"]]) {
    assert.equal(await totpAt(secret, Math.floor(t / 30)), code);
  }
});

test("TOTP accepts one step of drift and never the same step twice", async () => {
  const secret = base32(utf8("12345678901234567890"));
  const now = 1111111109 * 1000, step = Math.floor(1111111109 / 30);
  assert.equal(await checkTotp(secret, "081804", -1, now), step);
  assert.equal(await checkTotp(secret, "081 804", -1, now), step);
  assert.equal(await checkTotp(secret, "081804", step, now), null, "replay refused");
  assert.equal(await checkTotp(secret, await totpAt(secret, step - 1), -1, now), step - 1);
  assert.equal(await checkTotp(secret, await totpAt(secret, step - 2), -1, now), null, "too old");
  assert.equal(await checkTotp(secret, "12345", -1, now), null);
  assert.equal(await checkTotp(secret, "abcdef", -1, now), null);
});

test("base32 round-trips", () => {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  assert.deepEqual(fromBase32(base32(bytes)), bytes);
});

test("backup codes are only stored hashed and match however they are typed", async () => {
  const { codes, stored } = await makeBackupCodes();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const c of codes) assert.match(c, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  assert.ok(!JSON.stringify(stored).includes(codes[0]));
  assert.ok(stored.hashes.includes(await hashBackupCode(stored.salt, codes[3].toUpperCase().replace(/-/g, " "))));
});

// ---------------------------------------------------------------- Passkeys, with a software authenticator

const ORIGIN = "https://guide.example", RP = "guide.example";

function cbor(v) {
  const head = (major, n) => n < 24 ? [major << 5 | n] : n < 256 ? [major << 5 | 24, n] : [major << 5 | 25, n >> 8, n & 255];
  if (typeof v === "number") return Uint8Array.from(v >= 0 ? head(0, v) : head(1, -1 - v));
  if (typeof v === "string") { const b = utf8(v); return concat(Uint8Array.from(head(3, b.length)), b); }
  if (v instanceof Uint8Array) return concat(Uint8Array.from(head(2, v.length)), v);
  if (v instanceof Map) return concat(Uint8Array.from(head(5, v.size)), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)]));
  throw new Error("cbor: unsupported");
}

async function authenticator({ rpId = RP, uv = true } = {}) {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const id = crypto.getRandomValues(new Uint8Array(32));
  let count = 0;
  const flags = (at) => 0x01 | (uv ? 0x04 : 0) | (at ? 0x40 : 0);
  const authData = async (at) => {
    const c = new Uint8Array(4); new DataView(c.buffer).setUint32(0, ++count);
    const base = concat(await sha256(rpId), Uint8Array.of(flags(at)), c);
    if (!at) return base;
    const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, fromB64url(jwk.x)], [-3, fromB64url(jwk.y)]]));
    return concat(base, new Uint8Array(16), Uint8Array.of(0, id.length), id, cose);
  };
  const clientData = (type, challenge, origin) => utf8(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  return {
    async create(challenge, origin = ORIGIN) {
      const att = cbor(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", await authData(true)]]));
      return { id: b64url(id), rawId: b64url(id), type: "public-key", response: { clientDataJSON: b64url(clientData("webauthn.create", challenge, origin)), attestationObject: b64url(att), transports: ["internal"] } };
    },
    async get(challenge, origin = ORIGIN) {
      const cd = clientData("webauthn.get", challenge, origin), ad = await authData(false);
      const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, concat(ad, await sha256(cd))));
      // To DER, as authenticators send it.
      const int = (b) => { let i = 0; while (i < 31 && b[i] === 0) i++; b = b.slice(i); if (b[0] & 0x80) b = concat(Uint8Array.of(0), b); return concat(Uint8Array.of(2, b.length), b); };
      const seq = concat(int(raw.slice(0, 32)), int(raw.slice(32)));
      return { id: b64url(id), rawId: b64url(id), type: "public-key", response: { clientDataJSON: b64url(cd), authenticatorData: b64url(ad), signature: b64url(concat(Uint8Array.of(0x30, seq.length), seq)) } };
    },
  };
}

test("CBOR decodes what WebAuthn sends", () => {
  const { value } = decodeCbor(cbor(new Map([["a", 1], [-2, utf8("x")], [3, -7]])));
  assert.equal(value.get("a"), 1);
  assert.equal(value.get(3), -7);
  assert.throws(() => decodeCbor(Uint8Array.of(0x5f)));
});

test("a passkey registers and signs in; wrong site, challenge or replay is refused", async () => {
  const a = await authenticator();
  const pk = await verifyRegistration(await a.create("c1"), { challenge: "c1", origin: ORIGIN, rpId: RP });
  assert.equal(pk.alg, -7);
  pk.signCount = await verifyAssertion(await a.get("c2"), pk, { challenge: "c2", origin: ORIGIN, rpId: RP });
  assert.equal(pk.signCount, 2);

  await assert.rejects(verifyAssertion(await a.get("c3"), pk, { challenge: "other", origin: ORIGIN, rpId: RP }), /another request/);
  await assert.rejects(verifyAssertion(await a.get("c4", "https://evil.example"), pk, { challenge: "c4", origin: ORIGIN, rpId: RP }), /another site/);
  const old = await a.get("c5");
  pk.signCount = 99;
  await assert.rejects(verifyAssertion(old, pk, { challenge: "c5", origin: ORIGIN, rpId: RP }), /cloned/);

  const tampered = await a.get("c6"); pk.signCount = 0;
  const sig = fromB64url(tampered.response.signature); sig[sig.length - 1] ^= 1;
  tampered.response.signature = b64url(sig);
  await assert.rejects(verifyAssertion(tampered, pk, { challenge: "c6", origin: ORIGIN, rpId: RP }), /signature/);

  const other = await authenticator({ rpId: "evil.example" });
  await assert.rejects(verifyRegistration(await other.create("c7"), { challenge: "c7", origin: ORIGIN, rpId: RP }), /another site/);
  const noUv = await authenticator({ uv: false });
  await assert.rejects(verifyRegistration(await noUv.create("c8"), { challenge: "c8", origin: ORIGIN, rpId: RP }), /face, fingerprint or device PIN/);
});

// ---------------------------------------------------------------- The server's rules

function memoryKV() {
  const m = new Map();
  return { m, get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
}

function fakeGitHub(revoked) {
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u === "https://api.github.com/user") return Response.json({ id: 42, login: "editor" });
    if (u.startsWith("https://api.github.com/repos/")) return Response.json({ permissions: { push: true } });
    if (u.includes("/applications/") && init.method === "DELETE") { revoked.push(JSON.parse(init.body).access_token); return new Response(null, { status: 204 }); }
    throw new Error("unexpected fetch " + u);
  };
}

function client(env) {
  const jar = {};
  const call = async (path, body, method = "POST") => {
    const headers = { Origin: ORIGIN, "Content-Type": "application/json", Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ") };
    const request = new Request(`${ORIGIN}/api/2fa/${path}`, { method, headers, body: method === "POST" ? JSON.stringify(body ?? {}) : undefined });
    const res = await twoFactor({ request, env, params: { path: path.split("/") } });
    take(res);
    return { status: res.status, body: await res.json() };
  };
  const take = (res) => {
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const [k, v] = kv.split("="); if (v) jar[k] = v; else delete jar[k]; }
  };
  return { jar, call, take };
}

async function signInWithGitHub(env, c, token = "gho_secret") {
  const res = await startLogin(env, new Request(`${ORIGIN}/api/callback`), token);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("Location"), "/api/2fa/login/");
  c.take(res);
  assert.ok(c.jar[LOGIN_COOKIE]);
}

test("first sign-in: no token until a method is set up, then backup codes", async () => {
  const env = { GITHUB_REPO: "example/guide", EDITOR_AUTH: memoryKV(), GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "s" };
  const revoked = []; fakeGitHub(revoked);
  const c = client(env);
  await signInWithGitHub(env, c);

  const st = await c.call("login/state");
  assert.equal(st.body.setup, true);
  assert.ok(!JSON.stringify(st.body).includes("gho_secret"), "state never carries the token");

  // Can't take a verify path to the token when nothing is set up.
  assert.equal((await c.call("login/totp/verify", { code: "123456" })).status, 400);

  const setup = await c.call("login/totp/setup");
  assert.match(setup.body.uri, /^otpauth:\/\/totp\//);
  assert.match(setup.body.qr, /^data:image\/svg\+xml;base64,/);
  const bad = await c.call("login/totp/confirm", { code: "000000" });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.token, undefined);

  const step = Math.floor(Date.now() / 30000);
  const done = await c.call("login/totp/confirm", { code: await totpAt(setup.body.secret, step) });
  assert.equal(done.status, 200);
  assert.equal(done.body.token, "gho_secret");
  assert.equal(done.body.backupCodes.length, 10);
  assert.ok(!c.jar[LOGIN_COOKIE], "login cookie cleared");
  assert.ok(c.jar[SESSION_COOKIE], "security session opened");

  // The waiting sign-in is gone: the token can't be fetched twice.
  assert.equal((await c.call("login/state")).status, 401);

  const stored = JSON.parse(env.EDITOR_AUTH.m.get("user:42"));
  assert.ok(!JSON.stringify(stored).includes(done.body.backupCodes[0]), "backup codes stored hashed");
  assert.ok(![...env.EDITOR_AUTH.m.values()].some((v) => v.includes("gho_secret")), "token not left in the store");

  // Second sign-in: setting up again is refused; a backup code works once.
  const c2 = client(env);
  await signInWithGitHub(env, c2, "gho_two");
  assert.equal((await c2.call("login/state")).body.setup, false);
  assert.equal((await c2.call("login/totp/setup")).status, 403, "can't add a method at sign-in once one exists");
  assert.equal((await c2.call("login/passkey/create-options")).status, 403);
  const ok = await c2.call("login/backup/verify", { code: done.body.backupCodes[0] });
  assert.equal(ok.body.token, "gho_two");
  assert.equal(ok.body.backupLeft, 9);

  const c3 = client(env);
  await signInWithGitHub(env, c3, "gho_three");
  const reuse = await c3.call("login/backup/verify", { code: done.body.backupCodes[0] });
  assert.equal(reuse.status, 400);
  assert.equal(reuse.body.token, undefined);
});

test("wrong answers: five ends the sign-in and revokes the GitHub token", async () => {
  const env = { GITHUB_REPO: "example/guide", EDITOR_AUTH: memoryKV(), GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "s" };
  const revoked = []; fakeGitHub(revoked);
  const c = client(env);
  await signInWithGitHub(env, c, "gho_first");
  const setup = await c.call("login/totp/setup");
  await c.call("login/totp/confirm", { code: await totpAt(setup.body.secret, Math.floor(Date.now() / 30000)) });

  const c2 = client(env);
  await signInWithGitHub(env, c2, "gho_attacker");
  let last;
  for (let i = 0; i < 5; i++) last = await c2.call("login/totp/verify", { code: "000000" });
  assert.equal(last.status, 429);
  assert.equal(last.body.ended, true);
  assert.deepEqual(revoked, ["gho_attacker"]);
  assert.equal((await c2.call("login/state")).status, 401);
});

test("the security page needs a fresh second step to change anything", async () => {
  const env = { GITHUB_REPO: "example/guide", EDITOR_AUTH: memoryKV() };
  fakeGitHub([]);
  const c = client(env);
  await signInWithGitHub(env, c);
  const setup = await c.call("login/totp/setup");
  await c.call("login/totp/confirm", { code: await totpAt(setup.body.secret, Math.floor(Date.now() / 30000)) });

  const st = await c.call("settings/state");
  assert.equal(st.body.fresh, true);
  assert.equal(st.body.totp !== null, true);
  assert.ok(!JSON.stringify(st.body).includes(setup.body.secret), "secret never sent back");
  assert.equal((await c.call("settings/totp/remove")).status, 400, "can't remove the only method");

  // Ten minutes later it is no longer fresh.
  const key = `session:${c.jar[SESSION_COOKIE]}`;
  const rec = JSON.parse(env.EDITOR_AUTH.m.get(key)); rec.verifiedAt -= 11 * 60 * 1000;
  env.EDITOR_AUTH.m.set(key, JSON.stringify(rec));
  assert.equal((await c.call("settings/state")).body.fresh, false);
  assert.equal((await c.call("settings/backup/renew")).status, 403);
  assert.equal((await c.call("settings/passkey/create-options")).status, 403);

  // No session cookie: nothing.
  const stranger = client(env);
  assert.equal((await stranger.call("settings/state")).status, 401);
});

test("only this site's pages may call the API", async () => {
  const env = { GITHUB_REPO: "example/guide", EDITOR_AUTH: memoryKV() };
  const request = new Request(`${ORIGIN}/api/2fa/login/state`, { method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json" }, body: "{}" });
  assert.equal((await twoFactor({ request, env, params: { path: ["login", "state"] } })).status, 403);
  const form = new Request(`${ORIGIN}/api/2fa/login/state`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "text/plain" }, body: "{}" });
  assert.equal((await twoFactor({ request: form, env, params: { path: ["login", "state"] } })).status, 415);
});

test("without the EDITOR_AUTH store, sign-in stops instead of skipping the second step", async () => {
  fakeGitHub([]);
  await assert.rejects(startLogin({}, new Request(`${ORIGIN}/api/callback`), "gho_x"), /EDITOR_AUTH/);
});

test("someone who can't push to the repo is turned away and their token revoked", async () => {
  const revoked = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u === "https://api.github.com/user") return Response.json({ id: 7, login: "stranger" });
    if (u.startsWith("https://api.github.com/repos/")) return Response.json({ permissions: { push: false } });
    if (init.method === "DELETE") { revoked.push(JSON.parse(init.body).access_token); return new Response(null, { status: 204 }); }
    throw new Error(u);
  };
  await assert.rejects(startLogin({ GITHUB_REPO: "example/guide", EDITOR_AUTH: memoryKV(), GITHUB_CLIENT_ID: "i", GITHUB_CLIENT_SECRET: "s" }, new Request(`${ORIGIN}/api/callback`), "gho_x"), /can't make changes/);
  assert.deepEqual(revoked, ["gho_x"]);
  await assert.rejects(startLogin({ GITHUB_REPO: "example/guide", EDITOR_AUTH: memoryKV(), EDITOR_GITHUB_USERS: "editor" }, new Request(`${ORIGIN}/api/callback`), "gho_y"), /isn't allowed/);
});

test("there is no Security page to open: only the sign-in step has a page", async () => {
  const env = { GITHUB_REPO: "example/guide", EDITOR_AUTH: memoryKV() };
  const get = (path) => twoFactor({ request: new Request(`${ORIGIN}/api/2fa/${path}/`), env, params: { path: [path] } });
  assert.equal((await get("settings")).status, 404);
  const login = await get("login");
  assert.equal(login.status, 200);
  assert.match(login.headers.get("content-security-policy"), /frame-ancestors 'none'/);
});

test("without GITHUB_REPO, sign-in stops and says so", async () => {
  fakeGitHub([]);
  await assert.rejects(startLogin({ EDITOR_AUTH: memoryKV() }, new Request(`${ORIGIN}/api/callback`), "gho_z"), /GITHUB_REPO is not set/);
});
