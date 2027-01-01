// The Security panel, inside the editor: the "Security" button bottom right opens it over the
// editor. Here you add or remove passkeys and the authenticator app, make new backup codes and see
// recent sign-ins. There is no Security page of its own: this panel only talks to the server's
// /api/2fa/settings/ data, which answers nothing to a browser that hasn't done the full sign-in
// (GitHub plus the second step, which leaves an HttpOnly cookie), and changes need a second step
// from the last 10 minutes. The server code is in functions/api/2fa/; the sign-in step's own
// screen (functions/_lib/2fa/page.js) shares most of these helpers, so keep the two in step.
(function () {
  "use strict";

  // ---------------------------------------------------------------- Button and panel

  var button = document.createElement("button");
  button.type = "button";
  button.className = "security-pill";
  button.textContent = "Security";
  button.hidden = true;

  var overlay = document.createElement("div");
  overlay.className = "security-overlay";
  overlay.hidden = true;
  var panel = document.createElement("div");
  panel.className = "security-panel sec";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "sec-title");
  var closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "security-close";
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.textContent = "\u00d7";
  var body = document.createElement("div");
  body.className = "sec-body";
  body.innerHTML = '<h1 id="sec-title"></h1><p id="sec-lead" class="lead"></p><p id="sec-msg" class="msg" role="alert" hidden></p><div id="sec-view"></div>';
  panel.appendChild(closeBtn);
  panel.appendChild(body);
  overlay.appendChild(panel);

  var $ = function (id) { return document.getElementById(id); };
  var view, msg, state = null;

  // The sign-in (and so the panel) belongs to the base_url address in config.yml.
  var base = location.origin;
  fetch("config.yml", { cache: "no-store" }).then(function (r) { return r.text(); }).then(function (t) {
    var b = (t.match(/^\s+base_url:\s*(https:\/\/[\w.-]+)\s*$/m) || [])[1];
    if (b) base = b;
  }).catch(function () {});

  function open() {
    overlay.hidden = false;
    view = $("sec-view"); msg = $("sec-msg");
    closeBtn.focus();
    if (base !== location.origin) {
      show("Security", "");
      say("Security settings work on the address you sign in on. Open the editor at " + base + "/ and try again.");
      return;
    }
    show("Security", "Loading\u2026");
    start();
  }
  function shut() {
    overlay.hidden = true;
    if (view) view.textContent = "";
    button.focus();
  }
  button.addEventListener("click", open);
  closeBtn.addEventListener("click", shut);
  overlay.addEventListener("mousedown", function (e) { if (e.target === overlay) shut(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !overlay.hidden) shut(); });

  function signedIn() {
    try { var u = JSON.parse(localStorage.getItem("decap-cms-user") || "null"); return !!(u && u.token && u.backendName !== "proxy"); } catch (e) { return false; }
  }
  function update() { button.hidden = !signedIn(); if (button.hidden && !overlay.hidden) shut(); }
  function mount() { document.body.appendChild(button); document.body.appendChild(overlay); update(); setInterval(update, 3000); }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);

  // ---------------------------------------------------------------- Shared with the sign-in step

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
    $("sec-title").textContent = title;
    $("sec-lead").textContent = lead || "";
    $("sec-lead").hidden = !lead;
    view.textContent = "";
    say("");
  }
  function say(text, ok) { msg.textContent = text || ""; msg.hidden = !text; msg.className = ok ? "msg ok" : "msg"; }
  function when(iso) { try { return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return iso; } }

  function api(action, body) {
    return fetch("/api/2fa/settings/" + action, {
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
    if (err && err.ended) { show("Security", ""); say(err.message); return; }
    if (err && err.status === 403) { return start().then(function () { say(err.message); }); }
    var text = err && err.message ? err.message : String(err);
    if (err && err.triesLeft) text += " " + err.triesLeft + (err.triesLeft === 1 ? " try" : " tries") + " left.";
    say(text);
  }
  function busy(button, on) { if (button) button.disabled = on; }

  // ---------------------------------------------------------------- Passkeys (WebAuthn)

  function buf(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  function b64(ab) { var u = new Uint8Array(ab), s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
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
    var input = h("input", { type: "text", "class": "code", id: "sec-code-" + action.split("/")[0], autocomplete: numeric ? "one-time-code" : "off",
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
      var pkb = h("button", { type: "button", id: "sec-use-passkey", text: "Use a passkey", on: { click: function () {
        if (!supported()) { say("This browser can't use passkeys. Use another method."); return; }
        say(""); panel.textContent = ""; busy(pkb, true);
        usePasskey().then(done, function (err) { busy(pkb, false); failed(err); });
      } } });
      row.appendChild(pkb);
    }
    if (methods.totp) row.appendChild(h("button", { type: "button", id: "sec-use-totp", "class": methods.passkey ? "second" : "", text: "Enter an app code", on: { click: function () { pick("totp"); } } }));
    box.appendChild(row);
    box.appendChild(panel);
    if (methods.backup) box.appendChild(h("div", { "class": "row" }, h("button", { type: "button", id: "sec-use-backup", "class": "link", text: "Lost your phone or passkey? Use a backup code", on: { click: function () { pick("backup"); } } })));
    if (!methods.passkey && methods.totp) pick("totp");
    return box;
  }

  // ---------------------------------------------------------------- Settings

  function setupTotp(done) {
    return api("totp/setup").then(function (t) {
      show("Scan this code", "Open your authenticator app, add an account and scan the square. Then type the 6-digit code it shows.");
      var key = t.secret.replace(/(.{4})/g, "$1 ").trim();
      view.appendChild(h("img", { "class": "qr", src: t.qr, alt: "QR code for your authenticator app" }));
      view.appendChild(h("p", { "class": "note", text: "Can't scan? Choose \u201cEnter a setup key\u201d in the app and type:" }));
      view.appendChild(h("p", { "class": "secret", id: "sec-totp-secret", text: key }));
      view.appendChild(codeForm("The 6-digit code from the app", "123 456", "totp/confirm", true, done));
      view.appendChild(h("div", { "class": "row" }, h("button", { type: "button", "class": "link", text: "Back", on: { click: start } })));
    });
  }

  function backupCodes(codes, next, nextLabel) {
    show("Save your backup codes", "If you lose your phone or passkey, each code signs you in once. Keep them somewhere safe, such as your password manager. They won't be shown again.");
    var list = h("div", { "class": "codes", id: "sec-backup-codes" });
    codes.forEach(function (c) { list.appendChild(h("span", { text: c })); });
    view.appendChild(list);
    var text = location.host + " editor backup codes" + (state && state.login ? " for @" + state.login : "") + "\nMade " + new Date().toISOString().slice(0, 10) + ". Each code works once.\n\n" + codes.join("\n") + "\n";
    var copy = h("button", { type: "button", "class": "second", text: "Copy", on: { click: function () {
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { copy.textContent = "Copied"; }, function () { say("Couldn't copy. Select the codes and copy them by hand."); });
    } } });
    var save = h("button", { type: "button", "class": "second", text: "Download", on: { click: function () {
      var a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: "editor-backup-codes.txt" });
      document.body.appendChild(a); a.click(); a.remove();
    } } });
    view.appendChild(h("div", { "class": "row" }, copy, save));
    var go = h("button", { type: "button", id: "sec-codes-saved", disabled: true, text: nextLabel, on: { click: next } });
    var tick = h("input", { type: "checkbox", id: "sec-saved", on: { change: function () { go.disabled = !tick.checked; } } });
    view.appendChild(h("label", { "class": "check", "for": "sec-saved" }, tick, "I've saved these codes"));
    view.appendChild(h("div", { "class": "row" }, go));
  }

  function change(action, body, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    say("");
    api(action, body).then(function (r) {
      if (r.backupCodes) backupCodes(r.backupCodes, function () { drawSettings(r); }, "Done");
      else drawSettings(r, "Saved.");
    }, failed);
  }

  function drawSettings(s, note) {
    state = s;
    show("Security", "Signed in as @" + s.login + ". Each time you sign in to the editor, you confirm it's you with one of these.");
    if (note) say(note, true);
    if (s.backupLeft > 0 && s.backupLeft <= 3) say("Only " + s.backupLeft + " backup code" + (s.backupLeft === 1 ? "" : "s") + " left. Make new ones below.");
    var only = s.passkeys.length + (s.totp ? 1 : 0) === 1;

    view.appendChild(h("h2", { text: "Passkeys" }));
    if (!s.passkeys.length) view.appendChild(h("p", { "class": "note", text: "None yet." }));
    else {
      var ul = h("ul", { "class": "list", id: "sec-passkeys" });
      s.passkeys.forEach(function (p) {
        ul.appendChild(h("li", null, h("span", null, p.name, h("span", { "class": "meta", text: "Added " + when(p.createdAt) + (p.lastUsedAt ? " \u00b7 last used " + when(p.lastUsedAt) : " \u00b7 not used yet") })),
          only ? null : h("button", { type: "button", "class": "danger", text: "Remove", on: { click: function () { change("passkey/remove", { id: p.id }, "Remove the passkey \u201c" + p.name + "\u201d? It will stop working for this editor."); } } })));
      });
      view.appendChild(ul);
    }
    var nameInput = h("input", { type: "text", id: "sec-passkey-name", maxlength: 40, placeholder: "Name, e.g. iPhone" });
    var add = h("button", { type: "button", id: "sec-add-passkey", "class": "second", text: "Add a passkey", on: { click: function () {
      if (!supported()) { say("This browser can't make passkeys."); return; }
      busy(add, true); say("");
      addPasskey(nameInput.value).then(function (r) { if (r.backupCodes) backupCodes(r.backupCodes, function () { drawSettings(r); }, "Done"); else drawSettings(r, "Passkey added."); }, function (err) { busy(add, false); failed(err); });
    } } });
    view.appendChild(h("div", { "class": "row" }, nameInput, add));

    view.appendChild(h("h2", { text: "Authenticator app" }));
    if (s.totp) {
      view.appendChild(h("p", { "class": "note", text: "On since " + when(s.totp.createdAt) + "." }));
      view.appendChild(h("div", { "class": "row" },
        h("button", { type: "button", "class": "second", id: "sec-replace-totp", text: "Move to a new phone", on: { click: function () { setupTotp(function (r) { if (r.backupCodes) backupCodes(r.backupCodes, function () { drawSettings(r); }, "Done"); else drawSettings(r, "Authenticator app updated. The old one no longer works."); }).then(null, failed); } } }),
        only ? null : h("button", { type: "button", "class": "danger", id: "sec-remove-totp", text: "Remove", on: { click: function () { change("totp/remove", {}, "Turn off the authenticator app for this editor?"); } } })));
    } else {
      view.appendChild(h("p", { "class": "note", text: "Off." }));
      view.appendChild(h("div", { "class": "row" }, h("button", { type: "button", "class": "second", id: "sec-setup-totp", text: "Set up an app", on: { click: function () { setupTotp(function (r) { if (r.backupCodes) backupCodes(r.backupCodes, function () { drawSettings(r); }, "Done"); else drawSettings(r, "Authenticator app added."); }).then(null, failed); } } })));
    }
    if (only) view.appendChild(h("p", { "class": "note", text: "Add a second method before you remove this one, so you can't lock yourself out." }));

    view.appendChild(h("h2", { text: "Backup codes" }));
    view.appendChild(h("p", { "class": "note", id: "sec-backup-left", text: s.backupLeft + " of 10 left" + (s.backupCreatedAt ? ", made " + when(s.backupCreatedAt) : "") + "." }));
    view.appendChild(h("div", { "class": "row" }, h("button", { type: "button", "class": "second", id: "sec-renew-backup", text: "Make new codes", on: { click: function () { change("backup/renew", {}, "Make 10 new backup codes? The old ones will stop working."); } } })));

    view.appendChild(h("h2", { text: "Recent activity" }));
    var log = h("ul", { "class": "list" });
    (s.log || []).forEach(function (e) { log.appendChild(h("li", null, h("span", null, e.what, h("span", { "class": "meta", text: when(e.at) + (e.where ? " \u00b7 " + e.where : "") })))); });
    if (!(s.log || []).length) log.appendChild(h("li", { text: "Nothing yet." }));
    view.appendChild(log);

    view.appendChild(h("div", { "class": "row" }, h("button", { type: "button", text: "Done", on: { click: shut } })));
  }

  function start() {
    return api("state").then(function (s) {
      state = s;
      if (!s.fresh) {
        show("Security", "Signed in as @" + s.login + ". Confirm it's you to see and change how you sign in.");
        view.appendChild(verify(s.methods, function (r) { if (r.backupLeft === 0) say("That was your last backup code."); drawSettings(r); }));
        return;
      }
      drawSettings(s);
    }).then(null, failed);
  }
})();
