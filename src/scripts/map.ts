// Interactive maps: MapLibre GL rendering OpenFreeMap vector tiles (OpenStreetMap data,
// no API key) with our own monochrome style. Light and dark palettes follow the site theme.
// Three kinds: one shop (shop page), every shop in a guide (guide page), every city (guides page).
import { Map, Marker, NavigationControl, AttributionControl, LngLatBounds, setWorkerUrl } from "maplibre-gl";
import type { StyleSpecification, MapOptions } from "maplibre-gl";
import { esc } from "./dom";
import { readHours, status, localNow } from "./hours";
import "maplibre-gl/dist/maplibre-gl.css";
// Bundle MapLibre's tile worker (and the chunk it shares with the main library) as our own asset.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

setWorkerUrl(workerUrl);

type Palette = { land: string; water: string; park: string; building: string; buildingLine: string; minor: string; major: string; casing: string; rail: string; text: string; textMuted: string; halo: string };

const LIGHT: Palette = { land: "#f2f2f2", water: "#dcdcdc", park: "#e9e9e9", building: "#e6e6e6", buildingLine: "#dadada", minor: "#ffffff", major: "#ffffff", casing: "#e0e0e0", rail: "#cfcfcf", text: "#1a1a1a", textMuted: "#7a7a7a", halo: "#f2f2f2" };
const DARK: Palette = { land: "#141414", water: "#000000", park: "#181818", building: "#1c1c1c", buildingLine: "#232323", minor: "#262626", major: "#333333", casing: "#141414", rail: "#2a2a2a", text: "#e6e6e6", textMuted: "#8a8a8a", halo: "#141414" };

const TILES = "https://tiles.openfreemap.org";
const FONT = ["Noto Sans Regular"];
const FONT_B = ["Noto Sans Bold"];
const MAJOR = ["motorway", "trunk", "primary", "secondary", "tertiary"];

function style(p: Palette): StyleSpecification {
  const width = (base: number): any => ["interpolate", ["exponential", 1.6], ["zoom"], 12, base * 0.5, 15, base * 2, 18, base * 8];
  return {
    version: 8,
    glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
    sources: { omt: { type: "vector", url: `${TILES}/planet` } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": p.land } },
      { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": p.park } },
      { id: "landcover", type: "fill", source: "omt", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["grass", "wood"]]], paint: { "fill-color": p.park } },
      { id: "landuse", type: "fill", source: "omt", "source-layer": "landuse", filter: ["in", ["get", "class"], ["literal", ["cemetery", "stadium", "pitch", "playground"]]], paint: { "fill-color": p.park } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": p.water } },
      { id: "waterway", type: "line", source: "omt", "source-layer": "waterway", paint: { "line-color": p.water, "line-width": width(1) } },
      { id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 14, paint: { "fill-color": p.building, "fill-outline-color": p.buildingLine } },
      { id: "road-casing", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", MAJOR]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.casing, "line-width": width(2.6) } },
      { id: "path", type: "line", source: "omt", "source-layer": "transportation", minzoom: 15, filter: ["in", ["get", "class"], ["literal", ["path", "track"]]], paint: { "line-color": p.minor, "line-width": 1, "line-dasharray": [2, 1.5] } },
      { id: "road-minor", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ["minor", "service"]]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.minor, "line-width": width(1.2) } },
      { id: "road-major", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", MAJOR]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": p.major, "line-width": width(2) } },
      { id: "rail", type: "line", source: "omt", "source-layer": "transportation", filter: ["==", ["get", "class"], "rail"], paint: { "line-color": p.rail, "line-width": 1, "line-dasharray": [3, 3] } },
      { id: "water-name", type: "symbol", source: "omt", "source-layer": "water_name", layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": FONT, "text-size": 11, "symbol-placement": "point" }, paint: { "text-color": p.textMuted, "text-halo-color": p.halo, "text-halo-width": 1 } },
      { id: "road-name", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 14, layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 10.5, "symbol-placement": "line", "text-max-angle": 30 }, paint: { "text-color": p.textMuted, "text-halo-color": p.halo, "text-halo-width": 1.5 } },
      { id: "boundary", type: "line", source: "omt", "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": p.textMuted, "line-opacity": 0.35, "line-width": 0.8 } },
      { id: "country", type: "symbol", source: "omt", "source-layer": "place", maxzoom: 7, filter: ["==", ["get", "class"], "country"], layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": FONT, "text-size": 10.5, "text-transform": "uppercase", "text-letter-spacing": 0.12, "text-max-width": 8 }, paint: { "text-color": p.textMuted, "text-halo-color": p.halo, "text-halo-width": 1.2 } },
      { id: "place", type: "symbol", source: "omt", "source-layer": "place", filter: ["in", ["get", "class"], ["literal", ["suburb", "quarter", "neighbourhood"]]], layout: { "text-field": ["get", "name"], "text-font": FONT_B, "text-size": 10.5, "text-transform": "uppercase", "text-letter-spacing": 0.08, "text-max-width": 8 }, paint: { "text-color": p.text, "text-opacity": 0.6, "text-halo-color": p.halo, "text-halo-width": 1.5 } },
    ],
  };
}

const dark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
};


// Shared setup: theme-following style, zoom buttons and a credits line that stays folded
// behind its (i) button until someone asks for it.
// The maps draw with WebGL 2. A browser can switch it off (hardware acceleration off, or Chrome
// blocking it for a while after a graphics crash); then MapLibre can't start, so say so in the frame
// instead of leaving it empty. The Google Maps and Apple Maps buttons still work.
const webgl = (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })();
function mapOff(el: HTMLElement) {
  el.classList.add("is-off");
  const note = document.createElement("p");
  note.className = "map-note";
  note.textContent = "The map can't show in this browser right now: it needs WebGL, which is switched off. Restarting the browser, or turning hardware acceleration back on, usually brings it back.";
  el.append(note);
}

function createMap(el: HTMLElement, opts: Partial<MapOptions>) {
  if (!webgl) { mapOff(el); return null; }
  const touch = matchMedia("(pointer: coarse)").matches;
  let isDark = dark();
  const map = new Map({
    container: el.querySelector<HTMLElement>(".map-canvas")!,
    style: style(isDark ? DARK : LIGHT),
    attributionControl: false, pitchWithRotate: false, dragRotate: false,
    scrollZoom: false, cooperativeGestures: touch, fadeDuration: 0,
    ...opts,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new AttributionControl({ compact: true, customAttribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }), "bottom-right");
  // MapLibre opens the compact credits on first paint; fold them until the (i) is pressed.
  const fold = () => el.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  fold();
  map.once("load", () => { fold(); el.classList.add("is-ready"); });
  // "load" waits for every first tile; if one is slow or blocked, show the map anyway rather than an empty frame.
  setTimeout(() => el.classList.add("is-ready"), 2500);

  const sync = () => { const d = dark(); if (d !== isDark) { isDark = d; map.setStyle(style(d ? DARK : LIGHT)); } };
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", sync);
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return map;
}

export function mountMap(el: HTMLElement) {
  const lat = Number(el.dataset.lat), lng = Number(el.dataset.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
  const map = createMap(el, { center: [lng, lat], zoom: 15.5, minZoom: 11, maxZoom: 19 });
  if (!map) return;
  const pin = document.createElement("div");
  pin.className = "map-pin";
  pin.innerHTML = '<span class="map-pin-pulse"></span><span class="map-pin-dot"></span>';
  new Marker({ element: pin }).setLngLat([lng, lat]).addTo(map);
}

/* ---------- Many points, one card: guide and guides maps ---------- */
type Point = { id: string; lat: number; lng: number; name: string; url: string; size?: number };
export type ShopPoint = Point & { kind: "shop"; label: string; address: string; photo: string | null; hue: number };
export type CityPoint = Point & { kind: "city"; country: string; count: number; tz: string; photo: string | null; hue: number; art?: { d: string; fine: boolean }[] | null };

const hoursData = readHours();

function cardHtml(p: ShopPoint | CityPoint) {
  const go = p.kind === "shop" ? "View shop" : "Open guide";
  // A city without a photo shows its line-drawn landmark, as its guide card does.
  const art = p.kind === "city" && !p.photo && p.art ? p.art : null;
  const pic = p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy" decoding="async" />`
    : art ? `<svg class="ph-art" viewBox="0 0 240 300" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${art.map((l) => `<path d="${esc(l.d)}"${l.fine ? ' class="f"' : ""}/>`).join("")}</svg>` : "";
  const thumb = `<a class="mc-img ph${p.photo ? " has-img" : art ? " has-art" : ""}" href="${esc(p.url)}" style="--h:${Number(p.hue)}" tabindex="-1" aria-hidden="true">${pic}<span class="mc-go">${go}</span></a>`;
  if (p.kind === "shop") {
    const h = hoursData.shops[p.id], st = h ? status(h) : null;
    return `${thumb}<div class="mc-body"><span class="label">${esc(p.label)}</span><a class="mc-name" href="${esc(p.url)}">${esc(p.name)}</a>
      <p class="mc-addr">${esc(p.address)}</p>
      ${st ? `<p class="mc-status"><span class="sdot${st.open ? " open" : st.unknown ? " unknown" : ""}"></span>${esc(st.text)}</p>` : ""}</div>`;
  }
  const open = Object.values(hoursData.shops).filter((s) => s.city === p.id && status(s).open).length;
  const count = Number(p.count);
  return `${thumb}<div class="mc-body"><span class="label">${esc(p.country)}</span><a class="mc-name" href="${esc(p.url)}">${esc(p.name)}</a>
    <p class="mc-addr">${count} ${count === 1 ? "address" : "addresses"}, local time ${localNow(p.tz).time}</p>
    <p class="mc-status"><span class="sdot${open ? " open" : ""}"></span>${open} open now</p></div>`;
}

export function mountPointsMap(el: HTMLElement) {
  const points: (ShopPoint | CityPoint)[] = JSON.parse(el.querySelector("script[type='application/json']")?.textContent || "[]")
    .filter((p: Point) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (!points.length) return;
  const wide = el.dataset.scope === "world";
  const bounds = points.reduce((b, p) => b.extend([p.lng, p.lat]), new LngLatBounds([points[0].lng, points[0].lat], [points[0].lng, points[0].lat]));
  const map = createMap(el, {
    bounds, fitBoundsOptions: { padding: { top: 48, bottom: 48, left: 48, right: 56 }, maxZoom: wide ? 6 : 15 },
    minZoom: wide ? 2 : 9, maxZoom: 19,
  });
  if (!map) return;

  const card = document.createElement("div");
  card.className = "map-card";
  card.setAttribute("role", "dialog");
  card.hidden = true;
  el.appendChild(card);

  let active: { p: ShopPoint | CityPoint; dot: HTMLElement } | null = null;
  const close = () => {
    if (!active) return;
    active.dot.classList.remove("is-active"); active.dot.setAttribute("aria-expanded", "false");
    active = null; card.hidden = true; el.classList.remove("has-card");
  };
  const open = (p: ShopPoint | CityPoint, dot: HTMLElement, byKeyboard = false) => {
    if (active?.p === p) return close();
    close();
    active = { p, dot };
    dot.classList.add("is-active"); dot.setAttribute("aria-expanded", "true");
    card.setAttribute("aria-label", p.name);
    card.innerHTML = `${cardHtml(p)}<button type="button" class="mc-x" aria-label="Close">×</button>`;
    card.querySelector(".mc-x")!.addEventListener("click", () => { close(); dot.focus(); });
    card.hidden = false; el.classList.add("has-card");
    // Only keyboard users get focus moved into the card; a mouse or touch click never shows a ring.
    if (byKeyboard) card.querySelector<HTMLElement>(".mc-name")?.focus({ preventScroll: true });
    // Keep the chosen point clear of the card and the map edges.
    const pt = map.project([p.lng, p.lat]), W = el.clientWidth, H = el.clientHeight, cardH = card.offsetHeight;
    const narrow = W < 560;
    const safe = narrow ? { l: 24, r: W - 24, t: 24, b: H - cardH - 36 } : { l: card.offsetWidth + 48, r: W - 56, t: 32, b: H - 32 };
    if (pt.x < safe.l || pt.x > safe.r || pt.y < safe.t || pt.y > safe.b) {
      const tx = narrow ? W / 2 : (safe.l + safe.r) / 2, ty = narrow ? Math.max(safe.t, safe.b / 2) : H / 2;
      map.panBy([pt.x - tx, pt.y - ty], { duration: 350 });
    }
  };

  const markers: { p: ShopPoint | CityPoint; dot: HTMLElement }[] = [];
  // Larger points draw first so small ones stay clickable on top of them.
  [...points].sort((a, b) => (b.size ?? 0) - (a.size ?? 0)).forEach((p) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = `map-dot${p.kind === "city" ? " is-city" : ""}`;
    if (p.size) dot.style.setProperty("--s", `${p.size}px`);
    dot.setAttribute("aria-label", p.kind === "city" ? `${p.name}, ${p.count} addresses` : p.name);
    dot.setAttribute("aria-expanded", "false");
    dot.innerHTML = `<span class="map-dot-tip" aria-hidden="true">${esc(p.name)}</span>`;
    dot.addEventListener("click", (e) => { e.stopPropagation(); open(p, dot, e.detail === 0); });
    new Marker({ element: dot }).setLngLat([p.lng, p.lat]).addTo(map);
    markers.push({ p, dot });
  });
  map.on("click", close);

  // The guides page narrows the map along with the list: only matching points stay, in view.
  const applyFilter = () => {
    const ids = el.dataset.filter ? new Set(el.dataset.filter.split(",")) : null;
    const keep = points.filter((p) => !ids || ids.has(p.id));
    markers.forEach(({ p, dot }) => { dot.hidden = !!ids && !ids.has(p.id); });
    if (active && active.dot.hidden) close();
    if (!keep.length) return;
    const b = keep.reduce((b, p) => b.extend([p.lng, p.lat]), new LngLatBounds([keep[0].lng, keep[0].lat], [keep[0].lng, keep[0].lat]));
    map.fitBounds(b, { padding: { top: 48, bottom: 48, left: 48, right: 56 }, maxZoom: wide ? 6 : 15, duration: 500 });
  };
  el.addEventListener("guide:filter", applyFilter);
  // After expanding or collapsing, frame the points again (unless a card is open, then keep it in view).
  el.querySelector("[data-map-size]")?.addEventListener("click", () => {
    const wait = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 380;
    setTimeout(() => { map.resize(); if (active) map.easeTo({ center: [active.p.lng, active.p.lat], duration: 300 }); else applyFilter(); }, wait);
  });
  if (el.dataset.filter) map.once("load", applyFilter);
  el.addEventListener("keydown", (e) => { if (e.key === "Escape" && active) { const d = active.dot; close(); d.focus(); } });
}

/* ---------- Saved route: numbered stops joined by a line ---------- */
export type Stop = { n: number; lat: number; lng: number; name: string; url: string };

export function mountRouteMap(el: HTMLElement) {
  const map = createMap(el, { center: [2.35, 48.86], zoom: 12, minZoom: 9, maxZoom: 19 });
  if (!map) return null;
  let markers: Marker[] = [];
  let line: [number, number][] = [];
  const LINE = "plan-route";
  // A theme switch replaces the style, which drops our line; draw it again each time.
  const draw = () => {
    const data = { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: line } };
    const src = map.getSource(LINE) as any;
    if (src) { src.setData(data); return; }
    map.addSource(LINE, { type: "geojson", data });
    map.addLayer({ id: LINE, type: "line", source: LINE, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": dark() ? "#e6e6e6" : "#1a1a1a", "line-width": 2, "line-opacity": 0.55, "line-dasharray": [1.5, 2] } });
  };
  map.on("style.load", draw);

  const update = (stops: Stop[]) => {
    markers.forEach((m) => m.remove());
    const pts = stops.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng));
    markers = pts.map((s) => {
      const a = document.createElement("a");
      a.className = "map-num"; a.href = s.url; a.textContent = String(s.n);
      a.setAttribute("aria-label", `${s.n}. ${s.name}`); a.title = s.name;
      return new Marker({ element: a }).setLngLat([s.lng, s.lat]).addTo(map);
    });
    line = pts.map((s) => [s.lng, s.lat]);
    if (map.isStyleLoaded()) draw();
    if (!pts.length) return;
    const b = pts.reduce((b, p) => b.extend([p.lng, p.lat]), new LngLatBounds([pts[0].lng, pts[0].lat], [pts[0].lng, pts[0].lat]));
    map.fitBounds(b, { padding: 56, maxZoom: 16, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500 });
  };
  const resize = () => map.resize();
  return { update, resize };
}
