// The screen of the editor's second sign-in step, /api/2fa/login/, shown in the sign-in window
// after GitHub. (Security settings have no page of their own: they live in a panel inside the
// editor, public/admin/security.js, which shares most of the helpers below.)
// It holds no secrets and decides nothing: it asks the server, shows the answer, and passes
// passkey responses through.
// Its script and style are inline with a fresh nonce; nothing else may run (see the CSP below).
import { b64url, randomBytes } from "./crypto.js";
import { SITE_NAME, SITE_NAME_HTML } from "../site.js";

export function page() {
  const nonce = b64url(randomBytes(18));
  const title = "One more step";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — ${SITE_NAME_HTML} editor</title>
<style nonce="${nonce}">${CSS}</style></head>
<body><main>
<p class="brand">${SITE_NAME_HTML}</p>
<h1 id="title">${title}</h1>
<p id="lead" class="lead">Loading…</p>
<p id="msg" class="msg" role="alert" hidden></p>
<div id="view"></div>
</main>
<script nonce="${nonce}">${SCRIPT}</script>
</body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      // The sign-in window must keep its link to the editor that opened it, for the hand-off.
      "Cross-Origin-Opener-Policy": "unsafe-none",
    },
  });
}

const CSS = `
:root{--bg:#fff;--fg:#000;--fg2:rgba(0,0,0,.78);--muted:rgba(0,0,0,.56);--border:rgba(0,0,0,.1);--chip:#f2f2f2;--accent:#1234ff;--danger:#c0392b;--ok:#1a7a4a;color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 "Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:640px;margin:0 auto;padding:40px 24px 64px}
.brand{margin:0 0 48px;color:var(--muted);font-size:.9375rem}
h1{margin:0;font-size:clamp(2.25rem,7vw,3.25rem);line-height:1;letter-spacing:-.04em;font-weight:500}
h2{margin:40px 0 4px;font-size:1.25rem;font-weight:500;letter-spacing:-.01em}
.lead{margin:16px 0 28px;font-size:1.1875rem;color:var(--fg2);letter-spacing:-.01em}
p{margin:0 0 12px}
.note{color:var(--muted);font-size:.9375rem}
.msg{margin:0 0 20px;padding:12px 16px;border-radius:12px;background:#fdecea;color:var(--danger)}
.msg.ok{background:#e8f5ee;color:var(--ok)}
.msg[hidden],[hidden]{display:none!important}
button{display:inline-flex;align-items:center;justify-content:center;height:46px;padding:0 24px;border:0;border-radius:999px;background:var(--fg);color:var(--bg);font:inherit;font-size:.9375rem;font-weight:500;cursor:pointer}
button.second{background:var(--chip);color:var(--fg)}
button.link{height:auto;padding:0;background:none;color:var(--fg);text-decoration:underline;text-underline-offset:3px;font-weight:400}
button.danger{background:none;color:var(--danger);height:34px;padding:0 14px;border:1px solid var(--border)}
button:disabled{opacity:.45;cursor:default}
button:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:16px 0}
.choice{display:block;padding:20px;margin:0 0 12px;border:1px solid var(--border);border-radius:16px}
.choice strong{display:block;font-weight:500;font-size:1.0625rem}
.choice p{margin:4px 0 14px;color:var(--fg2)}
label{display:block;margin:12px 0 6px;font-size:.9375rem;color:var(--fg2)}
input[type=text]{width:100%;max-width:320px;height:46px;padding:0 14px;border:1px solid rgba(0,0,0,.2);border-radius:12px;font:inherit;font-size:1.0625rem}
input.code{max-width:220px;letter-spacing:.12em;font-variant-numeric:tabular-nums}
.check{display:flex;gap:10px;align-items:center;margin:16px 0;font-size:1rem;color:var(--fg)}
.qr{display:block;width:220px;height:220px;margin:8px 0 12px;image-rendering:pixelated}
.secret{font:500 1.0625rem/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.06em;word-break:break-all}
.codes{display:grid;grid-template-columns:repeat(2,max-content);gap:8px 32px;margin:8px 0 4px;padding:20px 24px;background:var(--chip);border-radius:16px;font:500 1.0625rem/1.4 ui-monospace,SFMono-Regular,Menlo,monospace}
ul.list{list-style:none;margin:8px 0 0;padding:0}
ul.list li{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 0;border-top:1px solid var(--border)}
ul.list li:last-child{border-bottom:1px solid var(--border)}
ul.list .meta{display:block;color:var(--muted);font-size:.875rem}
@media (max-width:420px){.codes{grid-template-columns:1fr}main{padding:28px 16px 48px}}
`;

// Plain ES5-style code, no libraries. Every piece of text from the server goes in with textContent.
const SCRIPT = `
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var view = $("view"), msg = $("msg"), state = null, origins = [location.origin];

  function h(tag, attrs) {
    var el = document.createElement(tag);
    for (var k in attrs || {}) {
      if (k === "text") el.textContent = attrs[k];
      else if (k === "on") for (var e in attrs.on) el.addEventListener(e, attrs.on[e]);
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    }
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) el.appendChild(typeof arguments[i] === "string" ? document.createTextNode(arguments[i]) : arguments[i]);
    return el;
  }
  function show(title, lead) {
    $("title").textContent = title;
    $("lead").textContent = lead || "";
    $("lead").hidden = !lead;
    view.textContent = "";
    say("");
  }
  function say(text, ok) { msg.textContent = text || ""; msg.hidden = !text; msg.className = ok ? "msg ok" : "msg"; }
  function when(iso) { try { return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return iso; } }

  function api(action, body) {
    return fetch("/api/2fa/login/" + action, {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.ok) return data;
        var err = new Error(data.error || "Something went wrong (" + r.status + ").");
        err.ended = !!data.ended; err.status = r.status; err.triesLeft = data.triesLeft;
        throw err;
      });
    });
  }
  // Shows what went wrong. A finished or cancelled sign-in leaves only the message.
  function failed(err) {
    if (err && err.ended) { show("Sign-in stopped", ""); say(err.message); return; }
    var text = err && err.message ? err.message : String(err);
    if (err && err.triesLeft) text += " " + err.triesLeft + (err.triesLeft === 1 ? " try" : " tries") + " left.";
    say(text);
  }
  function busy(button, on) { if (button) button.disabled = on; }

  // ---------------------------------------------------------------- Passkeys (WebAuthn)

  function buf(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  function b64(ab) { var u = new Uint8Array(ab), s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, ""); }
  function supported() { return !!(window.PublicKeyCredential && navigator.credentials); }
  function passkeyError(err) {
    if (err && (err.name === "NotAllowedError" || err.name === "AbortError")) return new Error("The passkey request was cancelled or timed out. Try again.");
    if (err && err.name === "InvalidStateError") return new Error("That passkey is already set up on this device.");
    if (err && err.name === "SecurityError") return new Error("Passkeys only work on the site's own address.");
    return err;
  }

  function usePasskey() {
    return api("passkey/options").then(function (o) {
      var pk = o.publicKey;
      pk.challenge = buf(pk.challenge);
      pk.allowCredentials = pk.allowCredentials.map(function (c) { c.id = buf(c.id); return c; });
      return navigator.credentials.get({ publicKey: pk }).catch(function (e) { throw passkeyError(e); });
    }).then(function (c) {
      return api("passkey/verify", { credential: { id: c.id, rawId: b64(c.rawId), type: c.type, response: {
        clientDataJSON: b64(c.response.clientDataJSON), authenticatorData: b64(c.response.authenticatorData),
        signature: b64(c.response.signature), userHandle: c.response.userHandle ? b64(c.response.userHandle) : null } } });
    });
  }

  function addPasskey(name) {
    return api("passkey/create-options").then(function (o) {
      var pk = o.publicKey;
      pk.challenge = buf(pk.challenge);
      pk.user.id = buf(pk.user.id);
      pk.excludeCredentials = pk.excludeCredentials.map(function (c) { c.id = buf(c.id); return c; });
      return navigator.credentials.create({ publicKey: pk }).catch(function (e) { throw passkeyError(e); });
    }).then(function (c) {
      return api("passkey/register", { name: name, credential: { id: c.id, rawId: b64(c.rawId), type: c.type, response: {
        clientDataJSON: b64(c.response.clientDataJSON), attestationObject: b64(c.response.attestationObject),
        transports: c.response.getTransports ? c.response.getTransports() : [] } } });
    });
  }

  // ---------------------------------------------------------------- Confirming it's you

  function codeForm(label, placeholder, action, numeric, done) {
    var input = h("input", { type: "text", "class": "code", id: "code-" + action.split("/")[0], autocomplete: numeric ? "one-time-code" : "off",
      inputmode: numeric ? "numeric" : "text", spellcheck: "false", autocapitalize: "off", placeholder: placeholder, maxlength: numeric ? 7 : 20 });
    var go = h("button", { type: "submit", text: "Continue" });
    var form = h("form", { on: { submit: function (e) {
      e.preventDefault();
      var code = input.value.trim();
      if (!code) { input.focus(); return; }
      busy(go, true);
      api(action, { code: code }).then(done, function (err) { busy(go, false); input.select(); failed(err); });
    } } }, h("label", { "for": input.id, text: label }), input, h("div", { "class": "row" }, go));
    setTimeout(function () { input.focus(); }, 0);
    return form;
  }

  function verify(methods, done) {
    var box = h("div");
    var panel = h("div");
    function pick(which) {
      say(""); panel.textContent = "";
      if (which === "totp") panel.appendChild(codeForm("The 6-digit code in your authenticator app", "123 456", "totp/verify", true, done));
      if (which === "backup") panel.appendChild(codeForm("One of your backup codes", "xxxx-xxxx-xxxx", "backup/verify", false, done));
    }
    var row = h("div", { "class": "row" });
    if (methods.passkey) {
      var pkb = h("button", { type: "button", id: "use-passkey", text: "Use a passkey", on: { click: function () {
        if (!supported()) { say("This browser can't use passkeys. Use another method."); return; }
        say(""); panel.textContent = ""; busy(pkb, true);
        usePasskey().then(done, function (err) { busy(pkb, false); failed(err); });
      } } });
      row.appendChild(pkb);
    }
    if (methods.totp) row.appendChild(h("button", { type: "button", id: "use-totp", "class": methods.passkey ? "second" : "", text: "Enter an app code", on: { click: function () { pick("totp"); } } }));
    box.appendChild(row);
    box.appendChild(panel);
    if (methods.backup) box.appendChild(h("div", { "class": "row" }, h("button", { type: "button", id: "use-backup", "class": "link", text: "Lost your phone or passkey? Use a backup code", on: { click: function () { pick("backup"); } } })));
    if (!methods.passkey && methods.totp) pick("totp");
    return box;
  }

  // ---------------------------------------------------------------- Setting up

  function setupChoices(done) {
    var wrap = h("div");
    var nameInput = h("input", { type: "text", id: "passkey-name", maxlength: 40, placeholder: "e.g. MacBook, iPhone, YubiKey" });
    var pkb = h("button", { type: "button", id: "setup-passkey", text: "Set up a passkey", on: { click: function () {
      if (!supported()) { say("This browser can't make passkeys. Use the authenticator app instead."); return; }
      say(""); busy(pkb, true);
      addPasskey(nameInput.value).then(done, function (err) { busy(pkb, false); failed(err); });
    } } });
    wrap.appendChild(h("div", { "class": "choice" }, h("strong", { text: "Passkey (recommended)" }),
      h("p", { text: "Face ID, Touch ID, Windows Hello, your phone or a security key. Nothing to type, and it can't be phished." }),
      h("label", { "for": "passkey-name", text: "Name it (optional)" }), nameInput, h("div", { "class": "row" }, pkb)));
    var tb = h("button", { type: "button", id: "setup-totp", "class": "second", text: "Set up an app", on: { click: function () { busy(tb, true); setupTotp(done).then(null, function (err) { busy(tb, false); failed(err); }); } } });
    wrap.appendChild(h("div", { "class": "choice" }, h("strong", { text: "Authenticator app" }),
      h("p", { text: "A 6-digit code that changes every 30 seconds, from Google Authenticator, Microsoft Authenticator, 1Password, Authy or similar." }),
      h("div", { "class": "row" }, tb)));
    return wrap;
  }

  function setupTotp(done) {
    return api("totp/setup").then(function (t) {
      show("Scan this code", "Open your authenticator app, add an account and scan the square. Then type the 6-digit code it shows.");
      var key = t.secret.replace(/(.{4})/g, "$1 ").trim();
      view.appendChild(h("img", { "class": "qr", src: t.qr, alt: "QR code for your authenticator app" }));
      view.appendChild(h("p", { "class": "note", text: "Can't scan? Choose “Enter a setup key” in the app and type:" }));
      view.appendChild(h("p", { "class": "secret", id: "totp-secret", text: key }));
      view.appendChild(codeForm("The 6-digit code from the app", "123 456", "totp/confirm", true, done));
      view.appendChild(h("div", { "class": "row" }, h("button", { type: "button", "class": "link", text: "Back", on: { click: start } })));
    });
  }

  function backupCodes(codes, next, nextLabel) {
    show("Save your backup codes", "If you lose your phone or passkey, each code signs you in once. Keep them somewhere safe, such as your password manager. They won't be shown again.");
    var list = h("div", { "class": "codes", id: "backup-codes" });
    codes.forEach(function (c) { list.appendChild(h("span", { text: c })); });
    view.appendChild(list);
    var text = ${JSON.stringify(SITE_NAME + " editor backup codes").replace(/</g, "\\u003c")} + (state && state.login ? " for @" + state.login : "") + "\\nMade " + new Date().toISOString().slice(0, 10) + ". Each code works once.\\n\\n" + codes.join("\\n") + "\\n";
    var copy = h("button", { type: "button", "class": "second", text: "Copy", on: { click: function () {
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { copy.textContent = "Copied"; }, function () { say("Couldn't copy. Select the codes and copy them by hand."); });
    } } });
    var save = h("button", { type: "button", "class": "second", text: "Download", on: { click: function () {
      var a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: "editor-backup-codes.txt" });
      document.body.appendChild(a); a.click(); a.remove();
    } } });
    view.appendChild(h("div", { "class": "row" }, copy, save));
    var go = h("button", { type: "button", id: "codes-saved", disabled: true, text: nextLabel, on: { click: next } });
    var tick = h("input", { type: "checkbox", id: "saved", on: { change: function () { go.disabled = !tick.checked; } } });
    view.appendChild(h("label", { "class": "check", "for": "saved" }, tick, "I've saved these codes"));
    view.appendChild(h("div", { "class": "row" }, go));
  }

  // ---------------------------------------------------------------- Sign-in window

  // The GitHub token goes to the editor window that opened this one, only if it is on this site.
  // Same hand-shake as Decap's own: we say "authorizing:github", the editor echoes it, we answer.
  function handOff(result) {
    var finish = function () {
      show("Signed in", "You can go back to the editor. This window will close.");
      if (!window.opener) { say("The editor window was closed, so the sign-in can't be finished. Close this window and sign in again."); return; }
      var message = "authorization:github:success:" + JSON.stringify({ token: result.token, provider: "github" });
      window.addEventListener("message", function (e) {
        if (origins.indexOf(e.origin) === -1 || e.data !== "authorizing:github") return;
        window.opener.postMessage(message, e.origin);
        setTimeout(function () { window.close(); }, 250);
      });
      window.opener.postMessage("authorizing:github", "*");
    };
    if (result.backupCodes) backupCodes(result.backupCodes, finish, "Continue to the editor");
    else finish();
  }

  function startLogin() {
    return api("state").then(function (s) {
      state = s; origins = s.origins || origins;
      if (s.setup) {
        show("Add a second step", "You're signed in to GitHub as @" + s.login + ". To keep the editor safe even if someone gets into GitHub, choose a second way to confirm it's you. You'll use it each time you sign in.");
        view.appendChild(setupChoices(handOff));
      } else {
        show("One more step", "You're signed in to GitHub as @" + s.login + ". Now confirm it's you.");
        view.appendChild(verify(s.methods, handOff));
      }
    });
  }

  function start() { return startLogin().then(null, failed); }
  start();
})();
`;
