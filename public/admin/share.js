// "Sharing and search" at the top of the preview pane: how the entry will look as a Google
// result and as a link shared in WhatsApp, iMessage, LinkedIn and so on, with checks for titles
// and descriptions that are too long or missing, and what the live page says right now.
//
// The titles and descriptions follow src/layouts/Base.astro; the share image addresses follow
// src/lib/og.ts. Keep them in step if those change.
(function () {
  var h = window.h;

  var cache = {};
  var once = function (key, fn) { return (cache[key] = cache[key] || fn()); };
  var toJS = function (m) { return m && m.toJS ? m.toJS() : m || {}; };
  var site = function (props) {
    return once("site", function () {
      return props.getCollection("settings", "site").then(function (e) { return toJS(e.get("data")); }).catch(function () { return {}; });
    });
  };
  var cityName = function (props, id) {
    return id ? once("city:" + id, function () {
      return props.getCollection("guides", id).then(function (e) { return toJS(e.get("data")).name || id; }).catch(function () { return id; });
    }) : Promise.resolve("");
  };

  // What the published page says in its <head> right now (same site, so it can be read).
  var live = function (path) {
    return fetch(path, { cache: "no-store" }).then(function (r) {
      if (!r.ok) return { missing: true, status: r.status };
      return r.text().then(function (html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var meta = function (sel) { var el = doc.querySelector(sel); return el ? el.getAttribute("content") || "" : ""; };
        var img = meta('meta[property="og:image"]');
        return {
          title: (doc.querySelector("title") || {}).textContent || "",
          description: meta('meta[name="description"]'),
          image: img ? new URL(img, location.href).pathname : "",
          noindex: /noindex/i.test(meta('meta[name="robots"]')),
        };
      });
    }).catch(function () { return { unreachable: true }; });
  };

  // ---------------------------------------------------------------- Per entry type

  // Each returns { path, title, description, image, auto, note } for the entry being edited.
  var pages = {
    home: function (d, s) {
      return { path: "/", title: d.title, description: d.description, image: d.shareImage, auto: "/og/home.jpg" };
    },
    about: function (d, s) {
      return { path: "/about/", title: d.title || "About", description: d.description, image: d.shareImage || s.shareImage, auto: "/og/about.jpg", fallback: "/og/default.jpg",
        note: !d.shareImage && s.shareImage ? "Using the share image from Site settings." : "" };
    },
    site: function (d, s) {
      return { path: "/guides/", title: "", description: d.description, image: d.shareImage, auto: "/og/default.jpg", site: d,
        note: "The share image and description here are used by pages that have none of their own, such as Guides, Addresses and Saved. Shown for the Guides page." };
    },
    shops: function (d, s, slug, city) {
      var page = d.slug || slug;
      return { path: page && d.city ? "/" + d.city + "/" + page + "/" : "", title: d.name + (city ? ", " + city : ""), description: d.lede, auto: slug && d.city ? "/og/shops/" + d.city + "/" + slug + ".jpg" : "" };
    },
    guides: function (d, s, slug) {
      return { path: slug ? "/" + slug + "/" : "", title: d.name, description: d.short || d.intro, auto: slug ? "/og/guides/" + slug + ".jpg" : "" };
    },
    edits: function (d, s, slug) {
      return { path: slug ? "/edits/" + slug + "/" : "", title: d.title, description: d.dek, auto: slug ? "/og/edits/" + slug + ".jpg" : "" };
    },
  };

  // ---------------------------------------------------------------- The panel

  var fullTitle = function (title, s) {
    var name = s.name || location.host;
    var full = title ? title + " — " + name : name;
    return title && full.length > 60 ? title : full;
  };
  var clip = function (text, n) { return text.length > n ? text.slice(0, n - 1).replace(/\s+\S*$/, "") + " …" : text; };

  var SharePanel = createClass({
    getInitialState: function () { return { site: null, city: "", live: null, size: null, failed: false }; },
    componentDidMount: function () {
      var self = this;
      site(this.props).then(function (s) { self.setState({ site: s }); });
      this.update();
    },
    componentDidUpdate: function () { this.update(); },
    // Look things up again only when the address, the city or the chosen image changes.
    update: function () {
      var self = this, d = toJS(this.props.entry.get("data"));
      var slug = this.props.entry.get("slug") || "";
      var cityKey = this.props.kind === "shops" ? d.city || "" : "";
      if (cityKey !== this._city) {
        this._city = cityKey;
        cityName(this.props, cityKey).then(function (c) { if (self._city === cityKey) self.setState({ city: c }); });
      }
      var info = pages[this.props.kind](d, this.state.site || {}, slug, this.state.city);
      if (info.path !== this._path) {
        this._path = info.path;
        this.setState({ live: null });
        if (info.path) live(info.path).then(function (l) { if (self._path === info.path) self.setState({ live: l }); });
      }
      var src = info.image ? String(this.props.getAsset(info.image) || info.image) : "";
      if (src !== this._src) {
        this._src = src;
        this.setState({ size: null, failed: false });
        if (src) {
          var img = new Image();
          img.onload = function () { if (self._src === src) self.setState({ size: { w: img.naturalWidth, h: img.naturalHeight } }); };
          img.onerror = function () { if (self._src === src && info.image) self.setState({ failed: true }); };
          img.src = src;
        }
      }
    },
    render: function () {
      var s = this.state.site;
      if (!s) return null;
      var d = toJS(this.props.entry.get("data"));
      var info = pages[this.props.kind](d, s, this.props.entry.get("slug") || "", this.state.city);
      var sd = info.site || s; // on Site settings, use the values being edited
      var liveNow = this.state.live;
      var title = this.props.kind === "site" ? (liveNow && liveNow.title) || fullTitle("Guides", sd) : fullTitle(info.title, s);
      var description = info.description || sd.description || sd.tagline || "";
      var base = (sd.url || location.origin).replace(/\/+$/, "");
      var url = info.path ? base + info.path : "";
      var imgSrc = info.image ? String(this.props.getAsset(info.image) || info.image) : info.auto;

      // Checks
      var checks = [];
      if (title.length > 60) checks.push(["warn", "The title is " + title.length + " characters. Google usually shows about 60, so the end may be cut."]);
      if (!info.description) checks.push(["info", "No description of its own: " + (description ? "the site description is used." : "search engines pick a line from the page.")]);
      else if (info.description.length > 160) checks.push(["warn", "The description is " + info.description.length + " characters. Google shows about 150–160."]);
      else if (info.description.length < 70) checks.push(["info", "The description is short (" + info.description.length + " characters). 110–160 gives search results more to show."]);
      var size = this.state.size;
      if (info.image && size) {
        if (size.w < 1200 || size.h < 630) checks.push(["warn", "The share image is " + size.w + " × " + size.h + ". Use at least 1200 × 630 so it stays sharp."]);
        else if (size.w / size.h < 1.3) checks.push(["info", "The share image is not landscape; it will be cropped to 1.91 : 1, keeping the most interesting part."]);
      }
      if (liveNow && liveNow.noindex) checks.push(["info", "This page is hidden from search engines on the live site."]);
      if (!info.image && info.auto) checks.push(["info", "The share image is made automatically from the name and cover photo. The picture is the published one; it updates about a minute after you publish."]);
      if (info.note) checks.push(["info", info.note]);

      var liveLine = !info.path ? "The address is set when you first publish."
        : !liveNow ? "Checking the live page…"
        : liveNow.unreachable ? "The live page could not be checked from here."
        : liveNow.missing ? "Not on the live site yet (" + liveNow.status + "). Publish to create it."
        : this.props.kind === "site" ? "Pages pick up these settings when you publish."
        : (liveNow.title === title && liveNow.description === description) ? "The live page matches what you see here."
        : "The live page shows the last published version. Publish to update it.";

      return h("section", { className: "share" },
        h("p", { className: "share-kicker" }, "Sharing and search"),
        h("div", { className: "share-grid" },
          h("div", { className: "share-block" },
            h("p", { className: "share-label" }, "Google"),
            h("div", { className: "serp" },
              h("p", { className: "serp-url" }, url ? url.replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/\//g, " › ") : base.replace(/^https?:\/\//, "")),
              h("p", { className: "serp-title" }, clip(title, 62)),
              h("p", { className: "serp-desc" }, clip(description, 160) || "—"),
            ),
          ),
          h("div", { className: "share-block" },
            h("p", { className: "share-label" }, "Shared link"),
            h("div", { className: "card" },
              info.image && this.state.failed ? h("div", { className: "card-img card-empty" }, "The chosen image can't be shown here, but it will be used once you publish.")
              : imgSrc ? h("img", { className: "card-img", src: imgSrc, alt: "", onError: info.fallback ? function (e) { if (!e.target.dataset.fb) { e.target.dataset.fb = 1; e.target.src = info.fallback; } } : null }) : h("div", { className: "card-img card-empty" }, "Share image appears after the first publish"),
              h("div", { className: "card-text" },
                h("p", { className: "card-site" }, base.replace(/^https?:\/\//, "")),
                h("p", { className: "card-title" }, clip(title, 90)),
                h("p", { className: "card-desc" }, clip(description, 120)),
              ),
            ),
          ),
        ),
        checks.length ? h("ul", { className: "checks" }, checks.map(function (c, i) { return h("li", { key: i, className: "check " + c[0] }, c[1]); })) : null,
        h("p", { className: "share-live" }, liveLine),
        url ? h("p", { className: "share-links" },
          h("a", { href: info.path, target: "_blank", rel: "noopener" }, "Open the page"),
          h("a", { href: "https://developers.facebook.com/tools/debug/?q=" + encodeURIComponent(url), target: "_blank", rel: "noopener" }, "Facebook sharing debugger"),
          h("a", { href: "https://www.linkedin.com/post-inspector/inspect/" + encodeURIComponent(url), target: "_blank", rel: "noopener" }, "LinkedIn post inspector"),
          h("a", { href: "https://search.google.com/test/rich-results?url=" + encodeURIComponent(url), target: "_blank", rel: "noopener" }, "Google rich results test"),
        ) : null,
        h("p", { className: "share-tip" }, "Changed a share image and apps still show the old one? Paste the address into the Facebook debugger and press Scrape again; WhatsApp and Messenger follow it. Other apps refresh within a few days."),
      );
    },
  });

  // Pages built from sections have no useful default preview: the panel is the whole preview.
  var PanelOnly = function (kind) {
    return createClass({ render: function () { return h("div", { className: "preview" }, h(SharePanel, Object.assign({ kind: kind }, this.props))); } });
  };

  // Shops, guides and articles: the panel, then the fields as Decap shows them by default.
  var PanelAndFields = function (kind) {
    return createClass({
      render: function () {
        var props = this.props;
        var fields = props.collection.get("fields").filter(function (f) { return f.get("widget") !== "hidden"; });
        return h("div", { className: "preview" },
          h(SharePanel, Object.assign({ kind: kind }, props)),
          h("div", { className: "fields" }, fields.map(function (f) { return h("div", { key: f.get("name") }, props.widgetFor(f.get("name"))); }).toArray()),
        );
      },
    });
  };

  CMS.registerPreviewTemplate("home", PanelOnly("home"));
  CMS.registerPreviewTemplate("about", PanelOnly("about"));
  CMS.registerPreviewTemplate("site", PanelOnly("site"));
  CMS.registerPreviewTemplate("shops", PanelAndFields("shops"));
  CMS.registerPreviewTemplate("guides", PanelAndFields("guides"));
  CMS.registerPreviewTemplate("edits", PanelAndFields("edits"));
})();
