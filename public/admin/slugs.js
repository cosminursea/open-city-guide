// Shop web addresses. When a shop is saved with a new address (a new Web address, or a new city):
// 1. the new address must be free: if a page already answers there (another shop), the save stops with a message;
// 2. the old address is added to "Old web addresses", so the build redirects it to the new one (astro.config.mjs).
// The address at the last save is kept in the hidden livePath field; shops saved before it existed use their file name.
(function () {
  var SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  // Does a page other than a redirect already answer at this address on the site?
  function taken(path) {
    return fetch(path, { cache: "no-store", credentials: "omit" })
      .then(function (r) { return r.ok && !r.redirected; })
      .catch(function () { return false; }); // offline or blocked: the build still refuses duplicates
  }

  CMS.registerEventListener({
    name: "preSave",
    handler: function (ev) {
      var entry = ev.entry;
      if (entry.get("collection") !== "shops") return;
      var data = entry.get("data");
      var file = entry.get("slug") || "";
      var city = String(data.get("city") || "").trim();
      var slug = String(data.get("slug") || "").trim().toLowerCase();
      if (slug && !SLUG.test(slug)) throw new Error("Web address: use lowercase letters, numbers and single hyphens only, e.g. corner-books.");
      var page = slug || file;
      if (!city || !page) return data.set("slug", slug);
      var path = "/" + city + "/" + page + "/";
      var was = data.get("livePath") || (!entry.get("newRecord") && file ? "/" + city + "/" + file + "/" : "");

      // Old web addresses: never the current one, add the previous one when the address moves.
      var former = data.get("formerUrls") || data.clear().toList();
      former = former.filter(function (u) { return u && u !== path; });
      if (was && was !== path && !former.includes(was)) former = former.push(was);
      var out = data.set("slug", slug).set("formerUrls", former).set("livePath", path);
      if (was === path) return out;

      return taken(path).then(function (yes) {
        if (yes) throw new Error("The web address " + path + " is already used by another shop. Choose a different Web address.");
        return out;
      });
    },
  });
})();
