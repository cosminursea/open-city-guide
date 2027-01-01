// Live deploy status, bottom left on every screen of the editor.
//
// Every Publish is a commit on the main branch, and Cloudflare Pages reports its build back to
// that commit on GitHub (a "check run"). This reads those with the GitHub sign-in the editor
// already has, so the badge shows what is happening to the live site right now:
//   Live          the newest change is on the site
//   Going live    the newest change is still building (checked every few seconds)
//   Failed        the newest build failed; the site still shows the last good version
//   Not connected not signed in to GitHub, or GitHub can't be reached
// Click the badge for the history of the latest changes and what became of each.
//
// The repo and branch come from config.yml. The token never leaves api.github.com.
(function () {
  var FAST = 4000;      // while a build is running, or right after a Publish
  var SLOW = 20000;     // otherwise
  var COUNT = 12;       // history length
  // The deployments part gives the real build time. If GitHub ever refuses it, the list still loads without.
  var withDeployments = true;
  var query = function () {
    return "query($o:String!,$n:String!,$b:String!){repository(owner:$o,name:$n){ref(qualifiedName:$b){target{... on Commit{history(first:" + COUNT + "){nodes{" +
      "oid abbreviatedOid messageHeadline committedDate url statusCheckRollup{contexts(first:20){nodes{__typename " +
      "... on CheckRun{name status conclusion detailsUrl startedAt completedAt} " +
      "... on StatusContext{context state targetUrl createdAt}}}}" +
      (withDeployments ? " deployments(first:4,orderBy:{field:CREATED_AT,direction:DESC}){nodes{createdAt statuses(first:15){nodes{state createdAt}}}}" : "") +
      "}}}}}}}";
  };

  var repo = null;          // { owner, name, branch }
  var items = [];           // newest first: { oid, short, title, url, at, state, link, started, finished }
  var site = "idle";        // live | building | failed | offline | idle (not loaded yet)
  var problem = "";         // why it is not connected
  var boostUntil = 0;       // poll fast until this time
  var timer = null;
  var busy = false;
  var wasBuilding = false;
  var justLive = 0;         // until when to say "Now live"
  var open = false;

  // ---------------------------------------------------------------- Page

  var root = document.createElement("div");
  root.className = "deploy";
  root.setAttribute("data-state", "idle");
  var button = document.createElement("button");
  button.type = "button";
  button.className = "deploy-pill";
  button.setAttribute("aria-haspopup", "true");
  button.setAttribute("aria-expanded", "false");
  var dot = document.createElement("span"); dot.className = "deploy-dot"; dot.setAttribute("aria-hidden", "true");
  var label = document.createElement("span"); label.className = "deploy-label";
  var detail = document.createElement("span"); detail.className = "deploy-detail";
  button.appendChild(dot); button.appendChild(label); button.appendChild(detail);
  var panel = document.createElement("div");
  panel.className = "deploy-panel";
  panel.hidden = true;
  root.appendChild(panel);
  root.appendChild(button);
  var live = document.createElement("div"); // read out by screen readers when the state changes
  live.className = "deploy-sr"; live.setAttribute("role", "status");
  root.appendChild(live);

  button.addEventListener("click", function () { toggle(!open); if (open) refresh(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && open) { toggle(false); button.focus(); } });
  document.addEventListener("mousedown", function (e) { if (open && !root.contains(e.target)) toggle(false); });

  function toggle(on) {
    open = on;
    panel.hidden = !on;
    button.setAttribute("aria-expanded", on ? "true" : "false");
    if (on) draw();
  }

  // ---------------------------------------------------------------- GitHub

  function token() {
    var keys = ["decap-cms-user", "netlify-cms-user"];
    for (var i = 0; i < keys.length; i++) {
      try {
        var u = JSON.parse(localStorage.getItem(keys[i]) || "null");
        if (u && u.token) return u.token;
      } catch (e) { /* storage blocked or not JSON */ }
    }
    return "";
  }

  function settings() {
    if (repo) return Promise.resolve(repo);
    return fetch("config.yml", { cache: "no-store" }).then(function (r) { return r.text(); }).then(function (t) {
      var block = (t.match(/^backend:[\s\S]*?(?=^\S)/m) || [t])[0];
      var slug = (block.match(/^\s+repo:\s*([\w.-]+)\/([\w.-]+)/m) || []);
      var branch = (block.match(/^\s+branch:\s*([\w./-]+)/m) || [])[1] || "main";
      if (!slug[1]) throw new Error("no repo");
      var top = function (key, fallback) { return ((t.match(new RegExp("^" + key + ":\\s*(\\S+)", "m")) || [])[1] || fallback).replace(/^\/+|\/+$/g, ""); };
      repo = { owner: slug[1], name: slug[2], branch: branch, mediaFolder: top("media_folder", ""), publicFolder: top("public_folder", "") };
      return repo;
    });
  }

  function refresh() {
    if (busy) return;
    busy = true;
    var t = token();
    var done = function () { busy = false; schedule(); };
    if (!t) { fail("Sign in to see deploys."); return done(); }
    settings().then(function (r) {
      return fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" },
        body: JSON.stringify({ query: query(), variables: { o: r.owner, n: r.name, b: "refs/heads/" + r.branch } }),
      });
    }).then(function (res) {
      if (res.status === 401) throw new Error("GitHub sign-in expired. Sign in again.");
      if (!res.ok) throw new Error("GitHub answered " + res.status + ".");
      return res.json();
    }).then(function (body) {
      var ref = body && body.data && body.data.repository && body.data.repository.ref;
      if ((!ref || !ref.target) && withDeployments && body && body.errors) { withDeployments = false; busy = false; return refresh(); }
      if (!ref || !ref.target) throw new Error((body && body.errors && body.errors[0] && body.errors[0].message) || "Could not read the repository.");
      update(ref.target.history.nodes.map(parse));
    }).catch(function (err) {
      fail(err && err.message && !/Failed to fetch|NetworkError|Load failed/i.test(err.message) ? err.message : "Can't reach GitHub.");
    }).then(done, done);
  }

  // One commit and the build(s) reported on it.
  function parse(n) {
    var all = ((n.statusCheckRollup && n.statusCheckRollup.contexts && n.statusCheckRollup.contexts.nodes) || []).filter(Boolean);
    var name = function (c) { return c.name || c.context || ""; };
    var pages = all.filter(function (c) { return /cloudflare|pages/i.test(name(c)); });
    var runs = pages.length ? pages : all;
    var state = "none", link = "", started = 0, finished = 0, running = false, failed = false, ok = false, cancelled = false;
    runs.forEach(function (c) {
      var s;
      if (c.__typename === "CheckRun") {
        if (c.status !== "COMPLETED") s = "building";
        else if (/^(SUCCESS|NEUTRAL|SKIPPED)$/.test(c.conclusion)) s = "ok";
        else if (c.conclusion === "CANCELLED") s = "cancelled";
        else s = "failed";
        link = link || c.detailsUrl || "";
        if (c.startedAt) started = started ? Math.min(started, Date.parse(c.startedAt)) : Date.parse(c.startedAt);
        if (c.completedAt) finished = Math.max(finished, Date.parse(c.completedAt));
      } else {
        s = c.state === "SUCCESS" ? "ok" : /^(PENDING|EXPECTED)$/.test(c.state) ? "building" : "failed";
        link = link || c.targetUrl || "";
        if (c.createdAt) finished = Math.max(finished, Date.parse(c.createdAt));
      }
      if (s === "building") running = true; else if (s === "failed") failed = true; else if (s === "ok") ok = true; else cancelled = true;
    });
    if (running) state = "building";
    else if (failed) state = "failed";
    else if (ok) state = "ok";
    else if (cancelled) state = "cancelled";
    var at = Date.parse(n.committedDate);
    // The check run Cloudflare posts starts and ends at the same moment, so it can't tell how long the
    // build took. GitHub's Deployment records can: created when the build is queued, "success" when it is live.
    var took = 0, tookFrom = "";
    ((n.deployments && n.deployments.nodes) || []).filter(Boolean).forEach(function (d) {
      var st = ((d.statuses && d.statuses.nodes) || []).filter(Boolean);
      var end = st.filter(function (x) { return x.state === "SUCCESS"; }).map(function (x) { return Date.parse(x.createdAt); });
      var begin = [Date.parse(d.createdAt)].concat(st.filter(function (x) { return /^(QUEUED|PENDING|IN_PROGRESS)$/.test(x.state); }).map(function (x) { return Date.parse(x.createdAt); }));
      if (end.length && Math.max.apply(null, end) - Math.min.apply(null, begin) > took) took = Math.max.apply(null, end) - Math.min.apply(null, begin), tookFrom = "built";
    });
    if (!took && finished - started >= 3000) took = finished - started, tookFrom = "built";
    // Last resort: how long after the change it went live.
    if (!took && finished - at > 0 && finished - at < 3600000) took = finished - at, tookFrom = "live";
    // Photo uploads are saved with "[skip ci]" (config.yml): Cloudflare builds nothing for them, and
    // they go live with the next Publish.
    if (state === "none" && /^\s*\[(ci[ -]skip|skip[ -]ci|cf-pages-skip)\]/i.test(n.messageHeadline || "")) state = "skipped";
    // A commit with no build reported yet is probably still waiting for Cloudflare to pick it up.
    if (state === "none" && Date.now() - at < 2 * 60000) state = "building";
    return {
      oid: n.oid, short: n.abbreviatedOid, title: n.messageHeadline, url: n.url, at: at, state: state,
      link: /^https:\/\//.test(link) ? link : n.url, started: started, finished: finished, took: took, tookFrom: tookFrom,
    };
  }

  function update(list) {
    items = list;
    problem = "";
    // The newest commit that actually has a build decides what the site is doing.
    var head = null;
    for (var i = 0; i < items.length && !head; i++) if (/^(ok|building|failed)$/.test(items[i].state)) head = items[i];
    var next = !head ? "idle" : head.state === "building" ? "building" : head.state === "failed" ? "failed" : "live";
    if (wasBuilding && next === "live") justLive = Date.now() + 8000;
    wasBuilding = next === "building";
    if (next === "building") boostUntil = Math.max(boostUntil, Date.now() + 15000);
    set(next);
  }

  function fail(why) {
    problem = why;
    wasBuilding = false;
    set("offline");
  }

  var announced = "";
  function set(next) {
    site = next;
    draw();
    var say = next === "live" ? "The site is live." : next === "building" ? "Your change is going live." : next === "failed" ? "The latest deploy failed." : "";
    if (say && say !== announced) live.textContent = say;
    announced = say;
  }

  function schedule() {
    clearTimeout(timer);
    if (document.hidden) return; // resumes when the tab is shown again
    timer = setTimeout(refresh, site === "building" || Date.now() < boostUntil ? FAST : SLOW);
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
  window.addEventListener("online", refresh);
  window.addEventListener("focus", refresh);

  // A Publish (or any save to GitHub) from the editor: look straight away, then keep checking
  // quickly until the build has started and finished.
  var nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    var p = nativeFetch.apply(this, arguments);
    try {
      var url = typeof input === "string" ? input : input && input.url;
      var method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
      if (method !== "GET" && method !== "HEAD" && /^https:\/\/api\.github\.com\/repos\//.test(url || "") && !/\/graphql/.test(url)) {
        p.then(function () {
          boostUntil = Date.now() + 90000;
          setTimeout(refresh, 1500);
        }, function () {});
      }
    } catch (e) { /* never get in the way of the editor */ }
    return p;
  };

  // Shared with photos.js: the GitHub sign-in and the repo settings from config.yml.
  window.studioGithub = { token: token, settings: settings };

  // ---------------------------------------------------------------- Drawing

  var ago = function (t) {
    var s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 45) return "just now";
    if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  };
  var span = function (t) {
    var s = Math.round(t / 1000);
    return s < 60 ? s + " s" : Math.floor(s / 60) + " min " + (s % 60 ? (s % 60) + " s" : "");
  };
  var text = function (tag, cls, str) { var e = document.createElement(tag); if (cls) e.className = cls; e.textContent = str; return e; };

  var NAMES = { ok: "Live", building: "Going live", failed: "Failed", cancelled: "Replaced by a newer change", skipped: "Saved, goes live with the next Publish", none: "No deploy" };

  function draw() {
    var shown = site === "idle" ? "offline" : site;
    root.setAttribute("data-state", shown);
    var head = null;
    for (var i = 0; i < items.length && !head; i++) if (/^(ok|building|failed)$/.test(items[i].state)) head = items[i];
    var l, d = "";
    if (site === "live") {
      l = Date.now() < justLive ? "Now live" : "Live";
      d = head ? (head.finished || head.at) && ago(head.finished || head.at) : "";
    } else if (site === "building") {
      l = "Going live";
      d = head ? head.title : "";
    } else if (site === "failed") {
      l = "Deploy failed";
      d = head ? head.title : "";
    } else {
      l = "Not connected";
      d = site === "idle" ? "Checking…" : problem;
    }
    label.textContent = l;
    detail.textContent = d;
    detail.hidden = !d;
    button.title = site === "offline" || site === "idle" ? problem : l + (d ? ": " + d : "");
    if (open) drawPanel();
  }

  function drawPanel() {
    panel.textContent = "";
    var top = document.createElement("div"); top.className = "deploy-top";
    top.appendChild(text("strong", "", "Deploys"));
    var siteLink = text("a", "deploy-site", "Open site ↗");
    siteLink.href = "/"; siteLink.target = "_blank"; siteLink.rel = "noopener";
    top.appendChild(siteLink);
    panel.appendChild(top);
    if (site === "offline" || site === "idle") {
      panel.appendChild(text("p", "deploy-note", site === "idle" ? "Checking GitHub…" : problem));
      return;
    }
    var list = document.createElement("ul");
    items.forEach(function (it) {
      var li = document.createElement("li");
      li.setAttribute("data-state", it.state);
      li.appendChild(Object.assign(document.createElement("span"), { className: "deploy-dot" }));
      var body = document.createElement("div"); body.className = "deploy-row";
      var a = text("a", "deploy-title", it.title || it.short);
      a.href = it.link; a.target = "_blank"; a.rel = "noopener";
      body.appendChild(a);
      var meta = NAMES[it.state] || "";
      if (it.state === "ok" && it.took) meta += it.tookFrom === "built" ? ", built in " + span(it.took) : ", live after " + span(it.took);
      body.appendChild(text("span", "deploy-meta", meta + " · " + ago(it.at)));
      li.appendChild(body);
      list.appendChild(li);
    });
    panel.appendChild(list);
  }

  // Keep "2 min ago" honest without asking GitHub again.
  setInterval(function () { if (items.length) draw(); }, 15000);

  function mount() { document.body.appendChild(root); refresh(); }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);

  // After signing in (the sign-in popup stores the user), start looking at once.
  window.addEventListener("storage", function (e) { if (e.key === "decap-cms-user" || e.key === "netlify-cms-user") refresh(); });
  var seen = token();
  setInterval(function () { var t = token(); if (t !== seen) { seen = t; refresh(); } }, 2000);
})();
