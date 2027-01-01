// A shop's photos, as a list of rows: paste the link to an Instagram post and the rest happens by
// itself. The site's server reads the post (functions/api/instagram.js): its photo at full size, the
// account and the day it was posted. The photo is then compressed here exactly like every other upload
// (uploads.js: MozJPEG, metadata dropped, never larger than Instagram's own file) and saved to the
// site's photos in the repo; the row shows it with the account and date, which can be corrected.
//
// - A shop starts with two empty rows; "Add a photo" adds as many more as needed.
// - The first row is the cover: the photo on cards, lists, maps and the share image. "Set as cover"
//   moves any row to the top.
// - Drag a row by its handle (or use ↑ ↓) to change the order; the shop page shows the same order.
// - A video post (a reel) is found by itself: its cover picture is saved, and the shop page puts a
//   play button on it that opens the video on Instagram. The Video tick box changes it by hand.
// - A post with several photos shows them all small under the link: the one the link points at (the
//   first, usually) is saved, and clicking another saves that one instead. A row saved earlier gets
//   them back with "Choose another photo from this post".
// - Links to anything else work the same way: a page of the shop's website, a LinkedIn post, an
//   article, or the address of a photo itself. The server picks the page's share picture and lists the
//   page's other large photos to choose from; the source (the site's name, or who posted on LinkedIn)
//   and the date, when the page gives one, fill in by themselves.
// - If Instagram won't give a post's photo, "Upload a photo" takes one from the computer instead, and
//   the account and date can be typed in.
// Publish waits until every photo has finished saving.
(function () {
  var h = window.h, createClass = window.createClass;
  if (!window.CMS || !h || !createClass) return;
  var MIN_ROWS = 2;
  var ENDPOINT = "/api/instagram";

  // ---------------------------------------------------------------- Links and dates

  // The same rules as the server (functions/_lib/instagram.js), so a wrong link is caught straight away.
  var HOSTS = /^(www\.|m\.)?(instagram\.com|instagr\.am)$/i;
  function parseLink(text) {
    text = String(text || "").trim();
    if (!text) return null;
    var u;
    try { u = new URL(/^[a-z]+:\/\//i.test(text) ? text : "https://" + text); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol) || !HOSTS.test(u.hostname)) return null;
    var parts = u.pathname.split("/").filter(Boolean);
    var at = parts.findIndex(function (p) { return /^(p|reel|reels|tv)$/.test(p); });
    if (at < 0 || at > 1 || !/^[A-Za-z0-9_-]{6,48}$/.test(parts[at + 1] || "")) return null;
    var n = Number(u.searchParams.get("img_index"));
    var slide = n >= 1 && n <= 20 && Math.floor(n) === n ? n : 1;
    return { code: parts[at + 1], slide: slide, url: "https://www.instagram.com/p/" + parts[at + 1] + "/" + (slide > 1 ? "?img_index=" + slide : "") };
  }
  // Any other web address (checked again, properly, on the server).
  function webLink(text) {
    text = String(text || "").trim();
    if (!text || parseLink(text)) return null;
    var u;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : "https://" + text); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.hostname.indexOf(".") < 0) return null;
    u.hash = "";
    return u.toString();
  }
  // A page's photos, as the picker shows them: loaded straight from the site, numbered.
  var webChoices = function (body) { return (body.choices || []).map(function (u, i) { return { slide: i + 1, thumb: u, src: u }; }); };
  var hostOf = function (url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };
  var samePost = function (a, b) { var x = parseLink(a), y = parseLink(b); return !!x && !!y && x.code === y.code && x.slide === y.slide; };

  // The day a post went up, in the shop's own time zone ("2026-09-14").
  function dayIn(iso, tz) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(d); }
    catch (e) { return d.toISOString().slice(0, 10); }
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var dayText = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || "") ? Number(s.slice(8)) + " " + MONTHS[Number(s.slice(5, 7)) - 1] + " " + s.slice(0, 4) : ""; };
  var kb = function (bytes) { return window.studioPhotos.kb(bytes); };

  // ---------------------------------------------------------------- Saving a photo to the site

  // One save at a time: GitHub refuses two commits to the same branch at the same moment.
  var queue = Promise.resolve();
  function serial(fn) { var p = queue.then(fn, fn); queue = p.catch(function () {}); return p; }

  function base64(blob) {
    return new Promise(function (ok, fail) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(",")[1] || ""); };
      r.onerror = function () { fail(new Error("Could not read the photo.")); };
      r.readAsDataURL(blob);
    });
  }

  // Saves to the repo's photo folder (media_folder in config.yml) the way the media library does: its
  // own commit, marked [skip ci] so it goes live with the next Publish. Resolves with the photo's
  // address as the site writes it ("/images/uploads/name.jpg").
  function save(file, name) {
    return serial(function () {
      if (!window.studioGithub) throw new Error("The editor isn't fully loaded. Reload the page.");
      return window.studioGithub.settings().then(function (r) {
        return base64(file).then(function (content) { return put(r, name, content, 0); });
      });
    });
  }
  function put(r, name, content, attempt) {
    var path = r.mediaFolder + "/" + name;
    var token = window.studioGithub.token();
    var local = !token && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    if (!token && !local) return Promise.reject(new Error("You're signed out. Sign in again, then paste the link once more."));
    var req = local
      // The editor on your computer (npx decap-server): saved straight to your files.
      ? fetch("http://localhost:8081/api/v1", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "persistMedia", params: { branch: r.branch, asset: { path: path, content: content, encoding: "base64" }, options: { commitMessage: "[skip ci] Upload " + path } } }) })
      : fetch("https://api.github.com/repos/" + r.owner + "/" + r.name + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), {
        method: "PUT",
        headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
        body: JSON.stringify({ message: "[skip ci] Upload " + path, content: content, branch: r.branch }),
      });
    return req.then(function (res) {
      // A file with that name already exists (422) or the branch moved on (409): try a fresh name.
      if ((res.status === 422 || res.status === 409) && attempt < 2) return put(r, name.replace(/(-[a-z0-9]{4})?(\.[a-z]+)$/, "-" + rand() + "$2"), content, attempt + 1);
      if (res.status === 401) throw new Error("Your GitHub sign-in has expired. Sign out and in again.");
      if (!res.ok) throw new Error("GitHub didn't save the photo (" + res.status + "). Try again.");
      return "/" + r.publicFolder + "/" + name;
    });
  }
  var rand = function () { return Math.random().toString(36).slice(2, 6); };

  // "papier-peint-ig-c4kmyxcllvz-3-k3f9.jpg": the shop, where the photo came from, and a short random ending
  // so it never clashes with a photo already saved.
  function fileName(shop, from, type) {
    var clean = window.studioPhotos.webName;
    var ext = type === "image/png" ? ".png" : type === "image/webp" ? ".webp" : ".jpg";
    return ((clean(shop).slice(0, 40) || "shop") + "-" + (clean(from).slice(0, 40) || "photo")).replace(/-+/g, "-") + "-" + rand() + ext;
  }
  // Photos already saved while the editor is open, by where they came from (a post and its photo
  // number, or a page's photo). Pasting the same link again or picking a photo already tried reuses
  // the saved file, so the repo doesn't fill up with copies of one photo.
  var stored = {};

  // A photo the server sent (base64): compressed like every upload, then saved, or the earlier save
  // of the same photo. Resolves with { image, file, size } (size: "820 KB → 310 KB").
  function storeImported(source, sent, shop, from, say) {
    if (stored[source]) return stored[source];
    var p = (async function () {
      var bytes = Uint8Array.from(atob(sent.data), function (c) { return c.charCodeAt(0); });
      var original = new File([bytes], "photo", { type: sent.type });
      say("Compressing the photo…");
      var small = original;
      try { small = await window.studioPhotos.compress(original); } catch (e) { small = original; }
      say("Saving the photo to the site…");
      var image = await save(small, fileName(shop, from, small.type));
      return { image: image, file: small, size: small.size < original.size ? kb(original.size) + " → " + kb(small.size) : kb(small.size) };
    })();
    stored[source] = p;
    p.catch(function () { delete stored[source]; });
    return p;
  }


  // ---------------------------------------------------------------- The rows

  var nextKey = 1;
  var blank = function () { return { key: nextKey++, image: "", post: "", username: "", date: "", credit: "", video: false, link: "", state: "", note: "", failed: false, preview: "", choices: [], page: "", source: "", picked: "" }; };
  var plain = function (v) { return v && typeof v.toJS === "function" ? v.toJS() : Array.isArray(v) ? v : []; };
  function fromValue(value) {
    var rows = plain(value).filter(function (p) { return p && typeof p === "object"; }).map(function (p) {
      var r = blank();
      ["image", "post", "username", "date", "credit", "source"].forEach(function (k) { if (typeof p[k] === "string") r[k] = p[k]; });
      if (typeof p.link === "string") r.page = p.link;
      r.video = p.video === true;
      r.link = r.post || r.page;
      return r;
    });
    while (rows.length < MIN_ROWS) rows.push(blank());
    return rows;
  }
  // What is saved: rows with a photo or a link, each with only the fields that are filled in.
  function toPlain(rows) {
    return rows.filter(function (r) { return r.image || r.post || r.page; }).map(function (r) {
      var o = {};
      ["image", "post", "username", "date", "credit"].forEach(function (k) { var v = String(r[k] || "").trim(); if (v) o[k] = v; });
      if (!r.post && r.page) { o.link = r.page; if (String(r.source || "").trim()) o.source = String(r.source).trim(); delete o.username; }
      if (r.video) o.video = true;
      return o;
    });
  }

  var Control = createClass({
    getInitialState: function () {
      this.lastSent = JSON.stringify(toPlain(fromValue(this.props.value)));
      return { rows: fromValue(this.props.value), drag: null, over: null };
    },
    componentDidUpdate: function (prev) {
      // The entry was loaded again (another shop, or a reload): start from what is saved.
      if (prev.value !== this.props.value) {
        var now = JSON.stringify(toPlain(fromValue(this.props.value)));
        if (now !== this.lastSent && !this.busy()) { this.lastSent = now; this.setState({ rows: fromValue(this.props.value) }); }
      }
    },
    busy: function () { return this.state.rows.some(function (r) { return r.state === "working"; }); },

    // Decap asks this before Publish.
    isValid: function () {
      var rows = this.state.rows;
      if (this.busy()) return { error: { message: "A photo is still being saved. Wait for it to finish, then Publish." } };
      var missing = rows.findIndex(function (r) { return (r.post || r.page) && !r.image; });
      if (missing >= 0) return { error: { message: "Photo " + (missing + 1) + " has a link but no photo yet. Upload the photo yourself, or remove the row." } };
      return true;
    },

    // Every change goes through here: the rows on screen, and the value Decap saves.
    set: function (rows, extra) {
      var self = this;
      while (rows.length < MIN_ROWS) rows.push(blank());
      this.setState(Object.assign({ rows: rows }, extra || {}), function () {
        var out = toPlain(self.state.rows);
        var json = JSON.stringify(out);
        if (json === self.lastSent) return;
        self.lastSent = json;
        var data = self.props.entry && self.props.entry.get && self.props.entry.get("data");
        if (data && data.clear) {
          // Decap keeps entries as Immutable data; build the list from an empty one of its own.
          var map = data.clear();
          self.props.onChange(out.reduce(function (list, o) { return list.push(map.merge(o)); }, map.toList()));
        } else self.props.onChange(out);
      });
    },
    update: function (key, change) {
      this.set(this.state.rows.map(function (r) { return r.key === key ? Object.assign({}, r, change) : r; }));
    },
    row: function (key) { return this.state.rows.find(function (r) { return r.key === key; }); },
    move: function (from, to) {
      var rows = this.state.rows.slice();
      if (to < 0 || to >= rows.length || from === to) return;
      rows.splice(to, 0, rows.splice(from, 1)[0]);
      this.set(rows);
    },
    cover: function (key) {
      var i = this.state.rows.findIndex(function (r) { return r.key === key; });
      if (i > 0) this.move(i, 0);
    },
    remove: function (key) {
      var r = this.row(key);
      if (r && r.preview) URL.revokeObjectURL(r.preview);
      this.set(this.state.rows.filter(function (x) { return x.key !== key; }));
    },
    add: function () {
      this.set(this.state.rows.concat(blank()), { focus: nextKey });
    },
    shopName: function () {
      var slug = (location.hash.match(/\/entries\/([^/?#]+)/) || [])[1];
      var e = this.props.entry;
      return slug ? decodeURIComponent(slug) : (e && e.getIn && e.getIn(["data", "name"])) || "shop";
    },
    timezone: function () { var e = this.props.entry; return (e && e.getIn && e.getIn(["data", "timezone"])) || "Europe/Paris"; },

    // ------------------------------------------------------------ Paste a link

    onLink: function (key, text, now) {
      var self = this;
      var was = this.row(key), a = parseLink(was && was.post), b = parseLink(text);
      var same = (a && b && a.code === b.code) || (was && was.page && webLink(text) === was.page);
      this.update(key, { link: text, failed: false, note: "", choices: same ? was.choices : [] });
      clearTimeout(this["t" + key]);
      var go = function () { self.fetchPost(key); };
      if (now) setTimeout(go, 0); else this["t" + key] = setTimeout(go, 700);
    },
    // Asks the site's server to read a post (functions/api/instagram.js).
    ask: async function (url, options) {
      var token = window.studioGithub && window.studioGithub.token();
      var res;
      try {
        res = await fetch(ENDPOINT, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (token || "") }, body: JSON.stringify(Object.assign({ url: url }, options || {})) });
      } catch (e) { throw new Error("The site's server can't be reached. Check your connection and try again."); }
      var body = null;
      try { body = await res.json(); } catch (e) { /* not JSON: the endpoint isn't there (the editor on your computer) */ }
      if (!res.ok || !body) throw new Error((body && body.error) || (res.status === 404 ? "Reading Instagram posts only works on the live editor. Upload the photo yourself instead." : "The server couldn't read that post (" + res.status + ")."));
      return body;
    },
    // A photo from the same post, chosen from its small pictures.
    pick: function (key, slide, src) {
      var r = this.row(key);
      if (!r || r.state === "working") return;
      if (src) return this.fetchWeb(key, r.page || webLink(r.link), src);
      var post = parseLink(r.post || r.link);
      if (!post) return;
      var url = "https://www.instagram.com/p/" + post.code + "/" + (slide > 1 ? "?img_index=" + slide : "");
      this.update(key, { link: url, failed: false });
      var self = this;
      setTimeout(function () { self.fetchPost(key, true); }, 0);
    },
    // The small pictures of a saved row's post, to choose another photo from it.
    loadChoices: async function (key) {
      var r = this.row(key), post = r && parseLink(r.post), page = r && !post && r.page;
      if ((!post && !page) || r.state === "working") return;
      this.update(key, { state: "working", failed: false, note: post ? "Getting the photos in this post…" : "Getting the photos on this page…" });
      try {
        var body = await this.ask(post ? post.url : page, { photo: false });
        var list = post ? body.choices || [] : webChoices(body);
        this.update(key, { state: "", choices: list, note: list.length > 1 ? "Click a photo to use it instead." : post ? "This post has only one photo." : "This page has no other photo." });
      } catch (err) {
        this.update(key, { state: "", failed: true, note: (err && err.message) || "Something went wrong. Try again." });
      }
    },
    fetchPost: async function (key, keepChoices) {
      var r = this.row(key);
      if (!r || r.state === "working") return;
      var text = String(r.link || "").trim();
      if (!text) return;
      var post = parseLink(text);
      if (!post) {
        var web = webLink(text);
        if (!web) return this.update(key, { failed: true, note: "That isn't a link that can be read. Paste the full address of an Instagram post, a page (the shop's website, a LinkedIn post) or a photo." });
        if (r.image && r.page === web) return this.update(key, { link: r.page });
        return this.fetchWeb(key, web, null);
      }
      if (r.image && samePost(r.post, post.url)) return this.update(key, { link: r.post });
      var twin = this.state.rows.findIndex(function (x) { return x.key !== key && x.post && samePost(x.post, post.url); });
      var self = this;
      var say = function (note) { self.update(key, { state: "working", note: note, failed: false }); };
      say("Getting the photo from Instagram…");
      var keep = keepChoices && r.choices.length > 1 && parseLink(r.post || "") && parseLink(r.post).code === post.code;
      try {
        var body = await this.ask(post.url, keep ? { choices: false } : null);
        if (!body.image) throw new Error("The server couldn't read that post.");
        var slide = body.slide > 1 ? body.slide : 1;
        var saved = await storeImported("ig:" + post.code + ":" + slide, body.image, this.shopName(), "ig-" + post.code + (slide > 1 ? "-" + slide : ""), say);
        var cur = this.row(key);
        if (!cur) return; // the row was removed meanwhile
        if (cur.preview) URL.revokeObjectURL(cur.preview);
        var size = (body.width && body.height ? body.width + " × " + body.height + ", " : "") + saved.size;
        var choices = keep ? cur.choices : body.choices || [];
        var notes = [body.video ? "This post is a video: its cover picture is used, with a play button that opens the video on Instagram." : body.note, !keep && choices.length > 1 && !body.note ? "This post has " + choices.length + " photos: click another below to use it instead." : "", twin >= 0 ? "Photo " + (twin + 1) + " is from the same post." : "", "Saved (" + size + "). Press Publish to put it on the site."].filter(Boolean);
        this.update(key, {
          state: "", failed: false, note: notes.join(" "), preview: URL.createObjectURL(saved.file), image: saved.image,
          post: body.post || post.url, link: body.post || post.url,
          username: body.username || cur.username, date: body.postedAt ? dayIn(body.postedAt, this.timezone()) : cur.date, credit: "", video: !!body.video, choices: choices,
        });
      } catch (err) {
        this.update(key, { state: "", failed: true, note: (err && err.message) || "Something went wrong. Try again, or upload the photo yourself." });
      }
    },

    // Any other page or photo: functions/_lib/webphoto.js reads it. `src` is one of the page's photos.
    fetchWeb: async function (key, url, src) {
      var r = this.row(key);
      if (!r || r.state === "working" || !url) return;
      var self = this;
      var say = function (note) { self.update(key, { state: "working", note: note, failed: false }); };
      say("Getting the photo from " + (hostOf(url) || "the page") + "…");
      try {
        var body = await this.ask(url, src ? { image: src } : null);
        if (!body.image) throw new Error("The server couldn't read that page.");
        var saved = await storeImported("web:" + (body.chosen || body.link || url), body.image, this.shopName(), hostOf(body.link) || "web", say);
        var cur = this.row(key);
        if (!cur) return;
        if (cur.preview) URL.revokeObjectURL(cur.preview);
        var choices = webChoices(body);
        var size = saved.size;
        var notes = [body.kind === "tiktok" ? "This is a TikTok video: its cover picture is used, with a play button that opens the video on TikTok." : body.note, !src && choices.length > 1 ? "This page has " + choices.length + " photos: click another below to use it instead." : "", body.postedAt ? "" : "The page doesn't say when it was published: add the date if you know it.", "Saved (" + size + "). Press Publish to put it on the site."].filter(Boolean);
        this.update(key, {
          state: "", failed: false, note: notes.join(" "), preview: URL.createObjectURL(saved.file), image: saved.image,
          post: "", username: "", page: body.link || url, link: body.link || url, source: body.source || cur.source,
          date: body.postedAt ? dayIn(body.postedAt, this.timezone()) : cur.date, credit: "", video: !!body.video,
          choices: src ? cur.choices : choices, picked: body.chosen || src || "",
        });
      } catch (err) {
        this.update(key, { state: "", failed: true, note: (err && err.message) || "Something went wrong. Try again, or upload the photo yourself." });
      }
    },

    // ------------------------------------------------------------ Upload a photo instead

    onFile: async function (key, file) {
      if (!file) return;
      if (!/^image\//i.test(file.type) && !/\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name)) return this.update(key, { failed: true, note: "That isn't a photo. Use a JPG, PNG or WebP." });
      var r = this.row(key);
      if (!r || r.state === "working") return;
      var post = parseLink(r.link), web = !post && webLink(r.link);
      this.update(key, { state: "working", failed: false, note: "Compressing the photo…" });
      try {
        var small = file;
        try { small = await window.studioPhotos.compress(file); } catch (e) { small = file; }
        this.update(key, { note: "Saving the photo to the site…" });
        var image = await save(small, fileName(this.shopName(), post ? "ig-" + post.code : file.name.replace(/\.[^.]+$/, ""), small.type));
        var cur = this.row(key);
        if (!cur) return;
        if (cur.preview) URL.revokeObjectURL(cur.preview);
        this.update(key, {
          state: "", image: image, preview: URL.createObjectURL(small), post: post ? post.url : web ? "" : cur.post, page: web || (post ? "" : cur.page), link: post ? post.url : web || cur.link,
          source: web && !cur.source ? hostOf(web) : cur.source,
          note: "Saved (" + (small.size < file.size ? kb(file.size) + " → " + kb(small.size) : kb(small.size)) + ")." + (post && (!cur.username || !cur.date) ? " Fill in the account and the date it was posted." : web && !cur.date ? " Fill in the date it was published, if you know it." : "") + " Press Publish to put it on the site.",
        });
      } catch (err) {
        this.update(key, { state: "", failed: true, note: (err && err.message) || "Could not save the photo. Try again." });
      }
    },

    // ------------------------------------------------------------ Drawing

    render: function () {
      var self = this, rows = this.state.rows, last = rows.length - 1;
      // Not in Decap's field box (classNameWrapper): each row is a box of its own, like the other fields.
      return h("div", { className: "igp", id: this.props.forID },
        h("ol", { className: "igp-list" }, rows.map(function (r, i) { return self.renderRow(r, i, last); })),
        h("div", { className: "igp-foot" },
          h("button", { type: "button", className: "igp-add", onClick: this.add }, "+ Add a photo"),
          h("span", { className: "igp-count" }, rows.filter(function (r) { return r.image; }).length + " of " + rows.length + " rows have a photo")));
    },

    renderRow: function (r, i, last) {
      var self = this, key = r.key, working = r.state === "working";
      var src = r.preview || r.image;
      var drag = this.state.drag, over = this.state.over;
      var isWeb = !r.post && !!r.page, origin = r.post || r.page, kind = isWeb ? "page" : "post";
      var cls = "igp-row" + (i === 0 ? " is-cover" : "") + (drag === key ? " is-dragging" : "") + (over === key && drag !== key ? " is-over" : "") + (working ? " is-working" : "");
      var id = function (name) { return "igp-" + key + "-" + name; };
      return h("li", {
        key: key, className: cls,
        onDragOver: function (e) { if (self.state.drag == null) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== key) self.setState({ over: key }); },
        onDrop: function (e) {
          if (self.state.drag == null) return;
          e.preventDefault();
          var from = self.state.rows.findIndex(function (x) { return x.key === self.state.drag; });
          self.setState({ drag: null, over: null });
          self.move(from, i);
        },
      },
        h("div", { className: "igp-side" },
          h("span", { className: "igp-handle", draggable: true, title: "Drag to change the order", "aria-hidden": "true",
            onDragStart: function (e) {
              e.dataTransfer.effectAllowed = "move";
              try { e.dataTransfer.setData("text/plain", "photo " + (i + 1)); e.dataTransfer.setDragImage(e.currentTarget.closest("li"), 24, 24); } catch (err) {}
              self.setState({ drag: key });
            },
            onDragEnd: function () { self.setState({ drag: null, over: null }); },
          }, h("svg", { viewBox: "0 0 12 20", width: 12, height: 20 }, [3, 9].map(function (x) { return [4, 10, 16].map(function (y) { return h("circle", { key: x + "-" + y, cx: x, cy: y, r: 1.6 }); }); }))),
          h("span", { className: "igp-num" }, i + 1),
          h("button", { type: "button", className: "igp-mv", disabled: i === 0, "aria-label": "Move photo " + (i + 1) + " up", onClick: function () { self.move(i, i - 1); } }, "↑"),
          h("button", { type: "button", className: "igp-mv", disabled: i === last, "aria-label": "Move photo " + (i + 1) + " down", onClick: function () { self.move(i, i + 1); } }, "↓")),
        h("div", { className: "igp-thumb" + (src ? " has-img" : "") },
          src ? h("img", { src: src, alt: "", draggable: false }) : h("span", null, working ? "" : "No photo yet"),
          working && h("span", { className: "igp-spin", "aria-hidden": "true" }),
          src && r.video && !working && h("span", { className: "igp-play", "aria-hidden": "true" }),
          src && (r.username || r.source || r.date) && h("span", { className: "igp-tags" }, (isWeb ? r.source : r.username) && h("span", null, isWeb ? r.source : r.username), r.date && h("span", null, dayText(r.date)))),
        h("div", { className: "igp-main" },
          h("div", { className: "igp-top" },
            h("label", { className: "igp-label", htmlFor: id("link") }, i === 0 ? "Cover photo: link to the Instagram post, page or photo" : "Link to the Instagram post, page or photo"),
            i === 0 ? h("span", { className: "igp-cover-badge" }, "Cover")
              : h("button", { type: "button", className: "igp-cover", disabled: !r.image || working, title: r.image ? "Use this photo on cards, lists and the share image" : "Add a photo first", onClick: function () { self.cover(key); } }, "Set as cover")),
          h("input", {
            id: id("link"), className: "igp-link", type: "url", inputMode: "url", placeholder: "Instagram post, the shop's website, a LinkedIn post…", value: r.link, disabled: working, autoFocus: self.state.focus === key,
            onChange: function (e) { self.onLink(key, e.target.value, false); },
            onPaste: function (e) { var t = e.clipboardData && e.clipboardData.getData("text"); if (t) { e.preventDefault(); self.onLink(key, t.trim(), true); } },
            onKeyDown: function (e) { if (e.key === "Enter") { e.preventDefault(); clearTimeout(self["t" + key]); self.fetchPost(key); } },
          }),
          r.note && h("p", { className: "igp-note" + (r.failed ? " is-failed" : ""), role: "status" }, r.note),
          r.choices.length > 1 && h("div", { className: "igp-pick", role: "group", "aria-label": "Photos in this " + kind }, r.choices.map(function (c) {
            var on = c.src ? c.src === r.picked : c.slide === ((parseLink(r.post) || {}).slide || 1);
            return h("button", { key: c.slide, type: "button", className: "igp-choice" + (on ? " is-on" : ""), disabled: working, "aria-pressed": on, title: on ? "The photo in use" : "Use photo " + c.slide + " of the " + kind, onClick: function () { if (!on) self.pick(key, c.slide, c.src); } },
              // A page's photos load straight from its site; one that won't load is hidden.
              h("img", { src: c.thumb, alt: "Photo " + c.slide + " of the " + kind + (c.video ? " (video)" : ""), draggable: false, referrerPolicy: "no-referrer", loading: "lazy", onError: function (e) { var b = e.target.closest("button"); if (b) b.hidden = true; } }),
              c.video && h("span", { className: "igp-play", "aria-hidden": "true" }),
              h("span", { className: "igp-choice-n" }, c.slide));
          })),
          h("div", { className: "igp-meta" },
            isWeb ? h("label", { htmlFor: id("user") }, "Source",
              h("input", { id: id("user"), type: "text", value: r.source, placeholder: "Papier Peint", maxLength: 60, disabled: working,
                onChange: function (e) { self.update(key, { source: e.target.value }); } }))
            : h("label", { htmlFor: id("user") }, "Account",
              h("input", { id: id("user"), type: "text", value: r.username, placeholder: "username", maxLength: 30, spellCheck: false, disabled: working,
                onChange: function (e) { self.update(key, { username: e.target.value.replace(/^@/, "").replace(/[^A-Za-z0-9._]/g, "") }); } })),
            h("label", { htmlFor: id("date") }, isWeb ? "Published on" : "Posted on",
              h("input", { id: id("date"), type: "date", value: r.date, disabled: working, onChange: function (e) { self.update(key, { date: e.target.value }); } })),
            h("label", { className: "igp-check", htmlFor: id("video") },
              h("input", { id: id("video"), type: "checkbox", checked: r.video, disabled: working, onChange: function (e) { self.update(key, { video: e.target.checked }); } }),
              "Video: show a play button that opens the post"),
            (r.credit || (!origin && r.image)) && h("label", { htmlFor: id("credit") }, "Credit",
              h("input", { id: id("credit"), type: "text", value: r.credit, placeholder: "Photographer", disabled: working, onChange: function (e) { self.update(key, { credit: e.target.value }); } }))),
          h("div", { className: "igp-actions" },
            h("label", { className: "igp-upload" + (working ? " is-disabled" : "") },
              r.image ? "Replace with a photo from your computer" : "Upload a photo instead",
              h("input", { type: "file", accept: "image/*", hidden: true, disabled: working, onChange: function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ""; self.onFile(key, f); } })),
            origin && !r.choices.length && h("button", { type: "button", className: "igp-more", disabled: working, onClick: function () { self.loadChoices(key); } }, "Choose another photo from this " + kind),
            origin && h("a", { href: origin, target: "_blank", rel: "noopener noreferrer" }, "Open the " + kind),
            h("button", { type: "button", className: "igp-remove", disabled: working, onClick: function () { self.remove(key); } }, "Remove"))));
    },
  });

  // The preview pane: the photos in order, with what will show on each.
  var Preview = createClass({
    render: function () {
      var rows = toPlain(fromValue(this.props.value));
      if (!rows.length) return h("p", null, "No photos yet.");
      return h("ol", null, rows.map(function (r, i) {
        return h("li", { key: i }, (i === 0 ? "Cover: " : "") + [r.username || r.source, dayText(r.date), r.credit && "Photo: " + r.credit].filter(Boolean).join(", ") || r.image);
      }));
    },
  });

  CMS.registerWidget("instagram-photos", Control, Preview);
})();
