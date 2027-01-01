// Media library uploads, on top of what Decap does by itself:
// - pick several files at once, or drop them anywhere on the open media library;
// - every photo is resized and compressed in the browser before it is uploaded;
// - drop a photo straight onto any image field in the editor (Storefront, Cover, Photo…): it is
//   compressed, uploaded and chosen for that field without opening the media library.
//
// Decap uploads one file per "change" of its file input, so the files are handed to that input
// one at a time, each after the previous upload has finished.
//
// Compression: photos are scaled down to 2400 px on the long side (the largest size the site
// shows, see src/components/Ph.astro), then saved as JPEG with MozJPEG, the same encoder the build
// uses. Quality 82 looks the same as the original on screen at a fraction of the size; the build
// then makes the small AVIF and WebP versions visitors actually download. Metadata (camera, GPS)
// is dropped. Images with transparency stay PNG. SVG, GIF and other files are uploaded as they are.
(function () {
  var MAX_EDGE = 2400;
  var QUALITY = 82;

  var ours = new WeakSet(); // change events this script sends, which Decap should handle
  var queue = [];
  var running = false;
  var totals = { n: 0, before: 0, after: 0, failed: [], names: [] };
  var pick = null; // set while a photo dropped on a field is being uploaded: { field, note }

  var modal = function () { return document.querySelector('.ReactModalPortal [data-ui~="StyledModal"]'); };
  var libraryInput = function () { return document.querySelector('.ReactModalPortal input[type="file"]'); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var kb = function (bytes) { return bytes >= 1e6 ? (bytes / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1e3)) + " KB"; };

  // ---------------------------------------------------------------- Several files, drag and drop

  // Let the upload button pick several files.
  new MutationObserver(function () {
    var input = libraryInput();
    if (input && !input.multiple) input.multiple = true;
  }).observe(document.documentElement, { childList: true, subtree: true });

  // Take the files before Decap sees them (this listener runs first, in the capture phase).
  window.addEventListener("change", function (e) {
    var input = e.target;
    if (!(input instanceof HTMLInputElement) || input.type !== "file" || !input.closest(".ReactModalPortal")) return;
    if (ours.has(e)) return;
    e.stopImmediatePropagation();
    var files = Array.prototype.slice.call(input.files || []);
    input.value = "";
    add(files);
  }, true);

  var hasFiles = function (e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") !== -1; };
  var dropping = function (on) {
    var m = modal();
    if (m) on ? m.setAttribute("data-dropping", "") : m.removeAttribute("data-dropping");
  };
  var fieldAt = function (e) { return e.target instanceof Element ? e.target.closest('[aria-label="image field"]') : null; };
  var marked = null; // the image field currently lit up as a drop target
  var mark = function (field) {
    if (marked === field) return;
    if (marked) marked.removeAttribute("data-drop");
    marked = field;
    if (field) field.setAttribute("data-drop", "");
  };
  document.addEventListener("dragover", function (e) {
    if (!hasFiles(e)) return;
    // Always stop the browser from opening a dropped file, which would lose unsaved edits.
    e.preventDefault();
    var open = !!libraryInput();
    var field = open || running ? null : fieldAt(e);
    e.dataTransfer.dropEffect = open || field ? "copy" : "none";
    dropping(open);
    mark(field);
  });
  document.addEventListener("dragleave", function (e) {
    if (!e.relatedTarget) { dropping(false); mark(null); } // left the window
  });
  document.addEventListener("drop", function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dropping(false);
    var field = marked || fieldAt(e);
    mark(null);
    var files = Array.prototype.slice.call(e.dataTransfer.files);
    if (libraryInput()) add(files);
    else if (field && !running) dropOnField(field, files);
  });

  // A photo dropped on an image field: open the library out of sight, upload through the same
  // pipeline as the library (compression, clean names), choose the new photo, close the library.
  // Resolves with true once the photo is in the field, false if it could not be added.
  function dropOnField(field, files) {
    return new Promise(async function (done) {
      var photos = files.filter(function (f) { return /^image\//i.test(f.type) || PHOTO_EXT.test(f.name); });
      if (!photos.length) { fieldNote(field, "That is not a photo. Drop a JPG, PNG or WebP.", true); return done(false); }
      var button = Array.prototype.find.call(field.querySelectorAll("button"), function (b) { return /choose/i.test(b.textContent); });
      if (!button || running) return done(false);
      document.documentElement.setAttribute("data-quiet-library", "");
      pick = { field: field, note: photos.length > 1 ? "Used the first of " + photos.length + " photos. " : "", done: done };
      button.click();
      for (var t = 0; t < 60 && !libraryInput(); t++) await sleep(50);
      if (!libraryInput()) return endPick("Could not open the media library. Try Choose an image.", true);
      add([photos[0]]);
    });
  }

  // Choose the uploaded photo in the hidden library, close it, then say how it went.
  async function endPick(message, failed) {
    var p = pick;
    pick = null;
    if (!failed && totals.names.length) {
      var name = totals.names[totals.names.length - 1];
      var insert = function () { return document.querySelector('.ReactModalPortal [data-ui~="InsertButton"]'); };
      var find = function () {
        var card = null;
        Array.prototype.forEach.call(document.querySelectorAll('.ReactModalPortal [data-ui~="CardText"]'), function (n) {
          if (n.textContent.trim() === name) card = n.closest('[data-ui~="Card"]') || n.parentNode;
        });
        return card;
      };
      for (var t = 0; t < 40 && !find(); t++) await sleep(50);
      if (find()) {
        // Select the new photo, never whatever was selected before. Clicking the selected card
        // unselects it, so if that happened click it once more.
        find().click();
        await sleep(100);
        if (insert() && insert().disabled && find()) find().click();
        for (var u = 0; u < 40 && insert() && insert().disabled; u++) await sleep(50);
        if (insert() && !insert().disabled) insert().click(); else failed = true;
      } else failed = true;
      for (var v = 0; v < 40 && libraryInput(); v++) await sleep(50);
    } else failed = true;
    document.documentElement.removeAttribute("data-quiet-library"); // if it is still open, show it
    if (p) fieldNote(p.field, failed ? (message || "Could not add the photo. Try Choose an image.") : p.note + message, failed);
    if (p && p.done) p.done(!failed);
  }

  // A line under the field, which goes away on its own.
  function fieldNote(field, text, failed) {
    var el = field.querySelector(".drop-note");
    if (!el) {
      el = document.createElement("div");
      el.className = "drop-note";
      el.setAttribute("role", "status");
      field.appendChild(el);
    }
    el.textContent = text;
    el.toggleAttribute("data-failed", !!failed);
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.remove(); }, failed ? 9000 : 6000);
  }

  function add(files) {
    if (!files.length) return;
    queue = queue.concat(files);
    if (!running) run();
  }

  async function run() {
    running = true;
    totals = { n: 0, before: 0, after: 0, failed: [], names: [] };
    var done = 0;
    while (queue.length) {
      var file = queue.shift();
      var total = done + queue.length + 1;
      status("Preparing " + (done + 1) + " of " + total + ": " + file.name);
      var out;
      try { out = await compress(file); } catch (err) { out = file; }
      out = rename(out);
      status("Uploading " + (done + 1) + " of " + total + ": " + out.name + (out !== file && out.size < file.size ? " (" + kb(file.size) + " → " + kb(out.size) + ")" : ""));
      try {
        await send(out);
        totals.n++; totals.before += file.size; totals.after += out.size; totals.names.push(out.name);
      } catch (err) {
        totals.failed.push(file.name);
        if (!libraryInput()) { queue = []; break; } // the media library was closed
      }
      done++;
    }
    running = false;
    var msg = totals.n === 1 ? "Uploaded 1 file" : "Uploaded " + totals.n + " files";
    if (totals.n && totals.after < totals.before) msg += ": " + kb(totals.before) + " → " + kb(totals.after);
    if (totals.failed.length) msg += ". Not uploaded: " + totals.failed.join(", ");
    status(msg, true);
    if (pick) {
      var saved = totals.after < totals.before ? " (" + kb(totals.before) + " → " + kb(totals.after) + ")" : "";
      endPick(totals.failed.length ? "Not uploaded: " + totals.failed.join(", ") : "Added " + totals.names[0] + saved, !!totals.failed.length);
    }
  }

  // Hand one file to Decap's upload input and wait until Decap has finished uploading it.
  async function send(file) {
    var input = libraryInput();
    if (!input) throw new Error("The media library is closed");
    var label = input.closest("label") || input.parentNode;
    var idle = label.textContent;
    var dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    var ev = new Event("change", { bubbles: true });
    ours.add(ev);
    input.dispatchEvent(ev);
    // Decap shows "Uploading..." on the button while it works.
    var busy = function () { var i = libraryInput(); return !!i && ((i.closest("label") || i.parentNode).textContent !== idle || i.disabled); };
    for (var t = 0; t < 30 && !busy(); t++) await sleep(50);
    for (var u = 0; u < 1800 && busy(); u++) await sleep(100);
    if (!libraryInput()) throw new Error("The media library was closed");
    await sleep(150);
  }

  // Tell the editor what is happening, in a line at the bottom of the media library.
  var hideTimer;
  function status(text, finished) {
    if (pick && !finished) fieldNote(pick.field, text, false);
    var m = modal();
    if (!m) return;
    var el = m.querySelector(".upload-status");
    if (!el) {
      el = document.createElement("div");
      el.className = "upload-status";
      el.setAttribute("role", "status");
      m.appendChild(el);
    }
    el.textContent = text;
    el.hidden = false;
    clearTimeout(hideTimer);
    if (finished) hideTimer = setTimeout(function () { el.hidden = true; }, 8000);
  }

  // ---------------------------------------------------------------- Names

  // "Café Façade (2)" → "cafe-facade-2": lowercase letters, digits and single hyphens.
  function webName(s) {
    return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  // Short, web-safe names: "Café Façade (2).HEIC" becomes "cafe-facade-2.jpg". A name already in
  // the library gets -2, -3… so an upload never replaces an existing photo.
  function rename(file) {
    var dot = file.name.lastIndexOf(".");
    var ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
    if (file.type === "image/jpeg") ext = "jpg";
    else if (file.type === "image/png") ext = "png";
    if (ext === "jpeg") ext = "jpg";
    var base = webName(dot > 0 ? file.name.slice(0, dot) : file.name).slice(0, 60) || "file";
    var taken = {};
    document.querySelectorAll('.ReactModalPortal [data-ui~="CardText"]').forEach(function (n) { taken[n.textContent.trim().toLowerCase()] = true; });
    var name = base + (ext ? "." + ext : "");
    for (var i = 2; taken[name]; i++) name = base + "-" + i + (ext ? "." + ext : "");
    return name === file.name ? file : new File([file], name, { type: file.type, lastModified: file.lastModified });
  }

  // ---------------------------------------------------------------- Compression

  var PHOTO = /^image\/(jpeg|png|webp|avif|heic|heif)$/i;
  var PHOTO_EXT = /\.(jpe?g|png|webp|avif|heic|heif)$/i;

  var encoder = null;
  function mozjpeg() {
    encoder = encoder || import(new URL("vendor/jsquash-jpeg/encode.js", document.baseURI).href).then(function (m) { return m.default; });
    return encoder;
  }

  async function compress(file) {
    if (!PHOTO.test(file.type) && !PHOTO_EXT.test(file.name)) return file;
    var bitmap;
    try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { return file; } // e.g. HEIC outside Safari

    var scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    var w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
    var canvas = shrink(bitmap, w, h);
    if (bitmap.close) bitmap.close();
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    var pixels = ctx.getImageData(0, 0, w, h);

    var blob, type;
    if (file.type !== "image/jpeg" && hasTransparency(pixels.data)) {
      // Logos and cut-outs keep their transparency. Only worth redoing if it got smaller.
      if (scale === 1) return file;
      blob = await new Promise(function (r) { canvas.toBlob(r, "image/png"); });
      type = "image/png";
    } else {
      type = "image/jpeg";
      try {
        var encode = await mozjpeg();
        blob = new Blob([await encode(pixels, { quality: QUALITY, progressive: true, optimize_coding: true })], { type: type });
      } catch (e) {
        // The encoder could not load: the browser's own JPEG is a little larger but fine.
        blob = await new Promise(function (r) { canvas.toBlob(r, type, 0.85); });
      }
    }
    if (!blob) return file;
    // Never upload something bigger than what was chosen, unless it had to be made smaller.
    if (blob.size >= file.size && scale === 1 && type === file.type) return file;
    var name = file.name.replace(/\.[^.]+$/, "") + (type === "image/png" ? ".png" : ".jpg");
    return new File([blob], name, { type: type, lastModified: Date.now() });
  }

  // Draw the image at the new size, halving in steps: one big jump down looks jagged.
  function shrink(source, w, h) {
    var sw = source.width, sh = source.height;
    var canvas = document.createElement("canvas");
    var ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    while (sw / 2 >= w && sh / 2 >= h) {
      var step = document.createElement("canvas");
      step.width = Math.round(sw / 2); step.height = Math.round(sh / 2);
      var sctx = step.getContext("2d");
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = "high";
      sctx.drawImage(source, 0, 0, step.width, step.height);
      source = step; sw = step.width; sh = step.height;
    }
    canvas.width = w; canvas.height = h;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, w, h);
    return canvas;
  }

  function hasTransparency(data) {
    for (var i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
    return false;
  }

  // Shared with instagram-photos.js, so its photos go through exactly the same steps and names.
  window.studioPhotos = { compress: compress, kb: kb, webName: webName };
})();
