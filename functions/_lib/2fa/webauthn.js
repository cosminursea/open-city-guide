// Passkeys (WebAuthn), checked on the server with Web Crypto. Kept deliberately small:
//   - no attestation: we ask for "none" and don't trust what a device says about its maker,
//     so any passkey works (iCloud Keychain, Google Password Manager, 1Password, a YubiKey…);
//   - the person must be present and verified (Face ID, fingerprint or device PIN) every time;
//   - the passkey is bound to this site's host name, so a look-alike site can't use it.
// Spec: https://www.w3.org/TR/webauthn-3/ (registration §7.1, authentication §7.2).
import { b64url, fromB64url, sha256, concat, sameBytes, sameText } from "./crypto.js";

// ES256, EdDSA and RS256: what current platform authenticators and security keys use.
export const ALGORITHMS = [-7, -8, -257];

const FLAG_UP = 0x01, FLAG_UV = 0x04, FLAG_AT = 0x40;

// ---------------------------------------------------------------- CBOR (just what WebAuthn uses)

export function decodeCbor(bytes, start = 0) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = start, depth = 0;
  const need = (n) => { if (pos + n > bytes.length) throw new Error("CBOR: truncated"); };
  const length = (info) => {
    if (info < 24) return info;
    if (info === 24) { need(1); return bytes[pos++]; }
    if (info === 25) { need(2); const v = view.getUint16(pos); pos += 2; return v; }
    if (info === 26) { need(4); const v = view.getUint32(pos); pos += 4; return v; }
    if (info === 27) { need(8); const hi = view.getUint32(pos), lo = view.getUint32(pos + 4); pos += 8; if (hi > 0x1fffff) throw new Error("CBOR: too large"); return hi * 2 ** 32 + lo; }
    throw new Error("CBOR: indefinite lengths are not used by WebAuthn");
  };
  const item = () => {
    if (++depth > 16) throw new Error("CBOR: too deep");
    need(1);
    const head = bytes[pos++], major = head >> 5, info = head & 31;
    let out;
    if (major === 0) out = length(info);
    else if (major === 1) out = -1 - length(info);
    else if (major === 2 || major === 3) {
      const n = length(info); need(n);
      const raw = bytes.slice(pos, pos + n); pos += n;
      out = major === 2 ? raw : new TextDecoder("utf-8", { fatal: true }).decode(raw);
    } else if (major === 4) {
      const n = length(info); out = [];
      for (let i = 0; i < n; i++) out.push(item());
    } else if (major === 5) {
      const n = length(info); out = new Map();
      for (let i = 0; i < n; i++) { const k = item(); out.set(k, item()); }
    } else if (major === 7 && info >= 20 && info <= 22) out = [false, true, null][info - 20];
    else throw new Error("CBOR: unsupported item");
    depth--;
    return out;
  };
  const value = item();
  return { value, end: pos };
}

// ---------------------------------------------------------------- Keys

// A COSE public key (inside the passkey's registration) as a JWK we can store and import.
function coseToJwk(cose) {
  if (!(cose instanceof Map)) throw new Error("Bad public key");
  const kty = cose.get(1), alg = cose.get(3);
  if (kty === 2 && alg === -7 && cose.get(-1) === 1) {
    const x = cose.get(-2), y = cose.get(-3);
    if (!(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) throw new Error("Bad P-256 key");
    return { alg: -7, jwk: { kty: "EC", crv: "P-256", x: b64url(x), y: b64url(y) } };
  }
  if (kty === 1 && alg === -8 && cose.get(-1) === 6) {
    const x = cose.get(-2);
    if (!(x instanceof Uint8Array) || x.length !== 32) throw new Error("Bad Ed25519 key");
    return { alg: -8, jwk: { kty: "OKP", crv: "Ed25519", x: b64url(x) } };
  }
  if (kty === 3 && alg === -257) {
    const n = cose.get(-1), e = cose.get(-2);
    if (!(n instanceof Uint8Array) || !(e instanceof Uint8Array) || n.length < 256) throw new Error("Bad RSA key");
    return { alg: -257, jwk: { kty: "RSA", n: b64url(n), e: b64url(e) } };
  }
  throw new Error("This passkey uses a key type the site doesn't accept");
}

const IMPORT = {
  [-7]: { name: "ECDSA", namedCurve: "P-256" },
  [-8]: { name: "Ed25519" },
  [-257]: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
};
const VERIFY = {
  [-7]: { name: "ECDSA", hash: "SHA-256" },
  [-8]: { name: "Ed25519" },
  [-257]: { name: "RSASSA-PKCS1-v1_5" },
};

const importKey = (alg, jwk) => crypto.subtle.importKey("jwk", jwk, IMPORT[alg], false, ["verify"]);

// WebAuthn's ECDSA signatures are DER; Web Crypto wants the two 32-byte numbers side by side.
function derToRaw(der) {
  let p = 0;
  const take = () => {
    if (der[p++] !== 0x02) throw new Error("Bad signature");
    const len = der[p++];
    let v = der.slice(p, p + len); p += len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) throw new Error("Bad signature");
    const out = new Uint8Array(32); out.set(v, 32 - v.length);
    return out;
  };
  if (der[p++] !== 0x30) throw new Error("Bad signature");
  if (der[p] & 0x80) p += 1 + (der[p] & 0x7f); else p++;
  return concat(take(), take());
}

// ---------------------------------------------------------------- Shared checks

function parseClientData(json, type, challenge, origin) {
  let data;
  try { data = JSON.parse(new TextDecoder().decode(json)); } catch { throw new Error("Bad client data"); }
  if (data.type !== type) throw new Error("Wrong kind of passkey response");
  if (!sameText(data.challenge, challenge)) throw new Error("This passkey response was for another request");
  if (data.origin !== origin) throw new Error("This passkey response came from another site");
  if (data.crossOrigin === true) throw new Error("Passkeys can't be used from inside another site");
  return data;
}

async function parseAuthData(auth, rpId) {
  if (auth.length < 37) throw new Error("Bad authenticator data");
  if (!sameBytes(auth.slice(0, 32), await sha256(rpId))) throw new Error("This passkey belongs to another site");
  const flags = auth[32];
  if (!(flags & FLAG_UP)) throw new Error("The passkey didn't confirm you were there");
  if (!(flags & FLAG_UV)) throw new Error("The passkey must check your face, fingerprint or device PIN");
  const signCount = new DataView(auth.buffer, auth.byteOffset + 33, 4).getUint32(0);
  return { flags, signCount };
}

const bytesOf = (s, what) => {
  try { return fromB64url(s); } catch { throw new Error(`Bad ${what}`); }
};

// ---------------------------------------------------------------- Registration

// `response` is the JSON the page sends: { id, rawId, type, response: { clientDataJSON, attestationObject, transports } }.
// Returns the passkey to store, or throws with a reason that can be shown.
export async function verifyRegistration(response, { challenge, origin, rpId }) {
  if (response?.type !== "public-key") throw new Error("Not a passkey");
  const rawId = bytesOf(response.rawId, "passkey id");
  const r = response.response ?? {};
  parseClientData(bytesOf(r.clientDataJSON, "client data"), "webauthn.create", challenge, origin);

  const att = decodeCbor(bytesOf(r.attestationObject, "attestation")).value;
  const auth = att instanceof Map ? att.get("authData") : null;
  if (!(auth instanceof Uint8Array)) throw new Error("Bad attestation");
  const { flags, signCount } = await parseAuthData(auth, rpId);
  if (!(flags & FLAG_AT)) throw new Error("The passkey sent no key");

  let p = 37 + 16; // after rpIdHash, flags, signCount and the AAGUID
  if (auth.length < p + 2) throw new Error("Bad authenticator data");
  const idLen = (auth[p] << 8) | auth[p + 1]; p += 2;
  if (idLen < 16 || idLen > 1023 || auth.length < p + idLen) throw new Error("Bad passkey id");
  const credId = auth.slice(p, p + idLen); p += idLen;
  if (!sameBytes(credId, rawId)) throw new Error("Passkey id mismatch");
  const { alg, jwk } = coseToJwk(decodeCbor(auth, p).value);
  await importKey(alg, jwk); // refuses a key that isn't valid

  const transports = Array.isArray(r.transports) ? r.transports.filter((t) => typeof t === "string" && /^[a-z-]{2,20}$/.test(t)).slice(0, 6) : [];
  return { id: b64url(credId), alg, jwk, signCount, transports };
}

// ---------------------------------------------------------------- Sign-in

// `passkey` is what verifyRegistration returned (as stored). Returns the new signature counter.
export async function verifyAssertion(response, passkey, { challenge, origin, rpId }) {
  if (response?.type !== "public-key") throw new Error("Not a passkey");
  if (!sameText(response.rawId, passkey.id)) throw new Error("Unknown passkey");
  const r = response.response ?? {};
  const clientData = bytesOf(r.clientDataJSON, "client data");
  const auth = bytesOf(r.authenticatorData, "authenticator data");
  const sig = bytesOf(r.signature, "signature");
  parseClientData(clientData, "webauthn.get", challenge, origin);
  const { signCount } = await parseAuthData(auth, rpId);

  const key = await importKey(passkey.alg, passkey.jwk);
  const signed = concat(auth, await sha256(clientData));
  let ok = false;
  try { ok = await crypto.subtle.verify(VERIFY[passkey.alg], key, passkey.alg === -7 ? derToRaw(sig) : sig, signed); } catch { ok = false; }
  if (!ok) throw new Error("The passkey's signature didn't match");

  // A counter that goes backwards means the passkey may have been copied. Passkeys that sync
  // between devices always report 0, which is fine.
  if ((signCount !== 0 || passkey.signCount !== 0) && signCount <= passkey.signCount) throw new Error("This passkey looks cloned; it was refused");
  return signCount;
}
