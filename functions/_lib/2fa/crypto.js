// Small building blocks for the editor's second sign-in step: encodings, random values, hashing,
// authenticator-app codes (TOTP, RFC 6238) and one-time backup codes. Web Crypto only, no packages.

const enc = new TextEncoder();

export const utf8 = (s) => enc.encode(s);

export function b64url(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s) {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("Not base64url");
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
export const randomId = () => b64url(randomBytes(32));

export async function sha256(data) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", typeof data === "string" ? utf8(data) : data));
}

export function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// Compares without stopping at the first difference, so timing says nothing about how close a guess was.
export function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
export const sameText = (a, b) => typeof a === "string" && typeof b === "string" && sameBytes(utf8(a), utf8(b));

// ---------------------------------------------------------------- Authenticator app (TOTP)

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32(bytes) {
  let bits = 0, value = 0, out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function fromBase32(s) {
  const clean = s.toUpperCase().replace(/[\s=]/g, "");
  let bits = 0, value = 0;
  const out = [];
  for (const c of clean) {
    const i = B32.indexOf(c);
    if (i < 0) throw new Error("Not base32");
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

const TOTP_PERIOD = 30;
export const newTotpSecret = () => base32(randomBytes(20));

export async function totpAt(secret, step) {
  const key = await crypto.subtle.importKey("raw", fromBase32(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setUint32(0, Math.floor(step / 2 ** 32));
  new DataView(counter.buffer).setUint32(4, step >>> 0);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const o = mac[19] & 15;
  const n = ((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(n % 1e6).padStart(6, "0");
}

// The step the code belongs to, or null. One step either side is accepted for clock drift; a step at or
// before lastStep has been used already, so a code that was seen once can't be played back.
export async function checkTotp(secret, code, lastStep = -1, now = Date.now()) {
  const c = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const step = Math.floor(now / 1000 / TOTP_PERIOD);
  let match = null;
  for (const s of [step - 1, step, step + 1]) if (sameText(await totpAt(secret, s), c) && s > lastStep) match = s;
  return match;
}

export function otpauthUrl(secret, account, issuer) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${TOTP_PERIOD}`;
}

// ---------------------------------------------------------------- Backup codes

// No 0/o, 1/l/i: easy to read off paper. 12 characters from 31 is about 59 bits per code.
const CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
const BACKUP_COUNT = 10;

function newBackupCode() {
  const r = randomBytes(12);
  let s = "";
  // 256 % 31 leaves a tiny bias; reject the top values so every character is equally likely.
  for (let i = 0; s.length < 12; i++) {
    const b = i < r.length ? r[i] : randomBytes(1)[0];
    if (b < 248) s += CODE_CHARS[b % 31];
  }
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

const normalizeBackupCode = (code) => String(code ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export async function hashBackupCode(salt, code) {
  return b64url(await sha256(`${salt}:${normalizeBackupCode(code)}`));
}

// New codes to show once, and what is kept: only their salted hashes.
export async function makeBackupCodes() {
  const salt = b64url(randomBytes(16));
  const codes = Array.from({ length: BACKUP_COUNT }, newBackupCode);
  const hashes = await Promise.all(codes.map((c) => hashBackupCode(salt, c)));
  return { codes, stored: { salt, hashes, createdAt: new Date().toISOString() } };
}
