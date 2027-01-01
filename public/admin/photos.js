// Show photos that are already saved. The editor stores a photo as /images/uploads/name.jpg (the
// address on the site), but the site never serves the original there: the build turns it into
// resized AVIF and WebP files under /_astro. So a saved photo in the editor would be a broken
// image. This loads the original from the GitHub repo instead (media_folder in config.yml), with
// the editor's own sign-in, and swaps it in. Needs deploy-status.js, which holds the sign-in.
(function () {
  var blobs = {};   // address -> Promise of a blob: URL
  var ctx = null;

  var folder = function () { return window.studioGithub ? window.studioGithub.settings().then(function (r) { ctx = r; return r; }) : Promise.reject(); };

  function load(path) {
    if (blobs[path]) return blobs[path];
    return (blobs[path] = folder().then(function (r) {
      var token = window.studioGithub.token();
      if (!token || !r.mediaFolder || !r.publicFolder) throw new Error("not available");
      var rel = path.replace(/^\/+/, "");
      if (rel.indexOf(r.publicFolder + "/") !== 0) throw new Error("not a media file");
      var file = rel.slice(r.publicFolder.length + 1).split("/").map(decodeURIComponent).map(encodeURIComponent).join("/");
      var api = "https://api.github.com/repos/" + r.owner + "/" + r.name + "/contents/" + r.mediaFolder.split("/").map(encodeURIComponent).join("/") + "/" + file + "?ref=" + encodeURIComponent(r.branch);
      return fetch(api, { headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw+json" } });
    }).then(function (res) {
      if (!res.ok) throw new Error("GitHub answered " + res.status);
      return res.blob();
    }).then(function (blob) {
      return URL.createObjectURL(blob);
    }).catch(function (err) { delete blobs[path]; throw err; }));
  }

  function fix(img) {
    var src = img.getAttribute("src") || "";
    if (!src || /^(blob|data):/.test(src)) return;
    var url;
    try { url = new URL(src, location.href); } catch (e) { return; }
    if (url.origin !== location.origin || img.getAttribute("data-photo") === src) return;
    if (!/^\/images\/[^?#]+\.(jpe?g|png|webp|avif|gif|svg)$/i.test(url.pathname)) return;
    img.setAttribute("data-photo", src); // tried once for this address
    load(url.pathname).then(function (blobUrl) {
      if (img.getAttribute("src") === src) img.src = blobUrl;
    }, function () { /* leave it: not signed in, or not in the repo yet */ });
  }

  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.tagName === "IMG") fix(node);
    var all = node.querySelectorAll ? node.querySelectorAll("img") : [];
    for (var i = 0; i < all.length; i++) fix(all[i]);
  }

  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.type === "attributes") fix(r.target);
      else for (var j = 0; j < r.addedNodes.length; j++) scan(r.addedNodes[j]);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });
})();
