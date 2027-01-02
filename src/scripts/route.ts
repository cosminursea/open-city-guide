// Route planning for the saved page:
// walking distances, stop order, opening status, the lazy route map and Google Maps links.
import { esc } from "./dom";
import { DAY_SHORT, DAY_LONG } from "../data/site";
import { mins, opens, closes, rangesText, visitAt, readHours, week, type Day, type Range } from "./hours";

// h: Mon..Sun, each a list of ranges (two with a lunch closure) or null when closed.
export type RShop = { id: string; name: string; url: string; address: string; lat: number; lng: number; h: Day[] };
type MapStop = { n: number; lat: number; lng: number; name: string; url: string };

const saveBtn = (s: { id: string; name: string }) => `<button class="save" data-save="${s.id}" aria-label="Save ${esc(s.name)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h8v11l-4-3-4 3z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg><span>Save</span></button>`;

/* Walking: straight-line distance, stretched a little for real streets, at 80 m a minute. */
export const metres = (a: RShop, b: RShop) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(x)) * 1.3;
};
const walkMin = (m: number) => Math.max(1, Math.round(m / 80));
export const legText = (m: number) => { const min = walkMin(m); return min <= 30 ? `${min} min walk` : `${(m / 1000).toFixed(1)} km, a short ride`; };
export const km = (list: RShop[]) => list.slice(1).reduce((t, s, i) => t + metres(list[i], s), 0) / 1000;

// Order stops so the walk stays short without turning up before a shop opens, as it closes or
// during its lunch break: every order is tried for a short route (about 40 minutes a shop), a
// greedy walk for long ones.
const VISIT = 40;
function cost(order: RShop[], day: number, from: number) {
  let t = Math.max(from, mins(opens(order[0].h[day]!))), total = 0;
  order.forEach((s, i) => {
    if (i) { const w = metres(order[i - 1], s) / 80; total += w; t += w; }
    const at = visitAt(s.h[day]!, t);
    if (at === null) total += 500;
    else if (at > t) { total += (at - t) * 0.6; t = at; }
    t += VISIT;
  });
  return total;
}
export function walkOrder<T extends RShop>(list: T[], day: number, from = 0): T[] {
  const byOpen = [...list].sort((a, b) => mins(opens(a.h[day]!)) - mins(opens(b.h[day]!)));
  if (list.length < 2) return byOpen;
  if (list.length <= 7) {
    let best = byOpen, bestCost = cost(byOpen, day, from);
    const permute = (done: T[], left: T[]) => {
      if (!left.length) { const c = cost(done, day, from); if (c < bestCost) { best = done; bestCost = c; } return; }
      left.forEach((s, i) => permute([...done, s], [...left.slice(0, i), ...left.slice(i + 1)]));
    };
    permute([], byOpen);
    return best;
  }
  const left = byOpen, out = [left.shift()!];
  while (left.length) {
    const last = out[out.length - 1];
    let k = 0; left.forEach((s, i) => { if (metres(last, s) < metres(last, left[k])) k = i; });
    out.push(left.splice(k, 1)[0]);
  }
  return out;
}
// Rough length of the day: browsing time plus walking, e.g. "about 3 h 20".
export const duration = (list: RShop[]) => {
  const m = list.length * VISIT + list.slice(1).reduce((t, s, i) => t + walkMin(metres(list[i], s)), 0);
  const rounded = Math.max(10, Math.round(m / 10) * 10), h = Math.floor(rounded / 60), r = rounded % 60;
  return h ? `about ${h} h${r ? ` ${r}` : ""}` : `about ${r} min`;
};

/* Google Maps walking directions. A link holds up to 10 stops, so longer routes come in parts. */
const MAPS_MAX = 10;
const gmaps = (list: RShop[]) => {
  const q = (s: RShop) => `${s.name}, ${s.address}`;
  const p = new URLSearchParams({ api: "1", origin: q(list[0]), destination: q(list[list.length - 1]), travelmode: "walking" });
  if (list.length > 2) p.set("waypoints", list.slice(1, -1).map(q).join("|"));
  return `https://www.google.com/maps/dir/?${p}`;
};
export function mapsLinks(list: RShop[]) {
  if (list.length < 2) return [];
  if (list.length <= MAPS_MAX) return [{ label: "Open in Google Maps", url: gmaps(list) }];
  const out: { label: string; url: string }[] = [];
  // Each part starts where the last one ended.
  for (let i = 0; i < list.length - 1; i += MAPS_MAX - 1) {
    const part = list.slice(i, i + MAPS_MAX);
    out.push({ label: `Stops ${i + 1}–${i + part.length} in Google Maps`, url: gmaps(part) });
  }
  return out;
}

/* Days: Today, Tomorrow and the weekend, the rest on request (the chosen one always shows). */
export function dayPicker(today: number, day: number) {
  const off = (d: number) => (d - today + 7) % 7;
  const days = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => off(a) - off(b));
  const label = (d: number) => off(d) === 0 ? "Today" : off(d) === 1 ? "Tomorrow" : DAY_SHORT[d];
  return `<div class="plan-days"><div class="seg" role="group" aria-label="Day">${days.map((d) => `<button type="button" data-plan-day="${d}" aria-pressed="${d === day}">${off(d) > 1 ? `<span aria-hidden="true">${label(d)}</span><span class="vh">${DAY_LONG[d]}</span>` : label(d)}</button>`).join("")}</div></div>`;
}
export const dayWord = (today: number, day: number) => day === today ? "today" : (day - today + 7) % 7 === 1 ? "tomorrow" : `on ${DAY_LONG[day]}`;

// "Open now", "Opens 11:00", "Reopens 14:00", "Closes at 19:30" or "Closed for today"; only for today.
function stopStatus(h: Range[] | null, isToday: boolean, now: number) {
  if (!h || !isToday) return "";
  if (now >= mins(closes(h))) return `<span class="stop-st is-off">Closed for today</span>`;
  const cur = h.find(([a, b]) => now >= mins(a) && now < mins(b));
  if (!cur) {
    const next = h.find(([a]) => now < mins(a))!;
    return `<span class="stop-st">${now > mins(opens(h)) ? "Reopens" : "Opens"} ${next[0]}</span>`;
  }
  const lunch = cur !== h[h.length - 1];
  return mins(cur[1]) - now <= 60 ? `<span class="stop-st is-soon">${lunch ? "Closes for lunch" : "Closes"} at ${cur[1]}</span>` : `<span class="stop-st is-open"><span class="sdot open"></span>Open now</span>`;
}

// One numbered stop: the walk from the last one (or a note), name, a detail line, that day's hours.
export function stopRow(o: { s: RShop; k: number; day: number; isToday: boolean; now: number; leg?: string; time?: string; meta?: string; text?: string }) {
  const h = o.s.h[o.day];
  return `<li class="stop${h && o.isToday && o.now >= mins(closes(h)) ? " is-past" : ""}">${o.leg ? `<p class="stop-leg">${esc(o.leg)}</p>` : ""}
    <div class="stop-row"><span class="stop-n" aria-hidden="true">${o.k}</span>
      <div class="stop-main">${o.time ? `<span class="stop-time">${esc(o.time)}</span> ` : ""}<a class="nm" href="${esc(o.s.url)}">${esc(o.s.name)}</a>
        ${o.meta ? `<p class="small muted">${esc(o.meta)}</p>` : ""}${o.text ? `<p class="stop-text">${esc(o.text)}</p>` : ""}</div>
      <div class="stop-hours">${h ? `<time>${rangesText(h)}</time>` : ""}${stopStatus(h, o.isToday, o.now)}</div>
      <div class="stop-save">${saveBtn(o.s)}</div></div></li>`;
}

// The panel the planner draws into: the controls, a status line for screen readers, the route and its map.
export function planShell(box: HTMLElement) {
  box.innerHTML = `<div class="plan-controls" data-plan-controls></div>
  <p class="vh" role="status" data-plan-status></p>
  <div class="plan-body"><div class="plan-main" data-plan-main></div>
    <div class="plan-map" data-plan-map-wrap><div class="map" data-plan-map role="region" aria-label="Map of the route"><div class="map-canvas"></div></div></div></div>`;
  const q = (s: string) => box.querySelector<HTMLElement>(s)!;
  return { controls: q("[data-plan-controls]"), main: q("[data-plan-main]"), statusEl: q("[data-plan-status]"), mapWrap: q("[data-plan-map-wrap]"), map: lazyRouteMap(q("[data-plan-map]")) };
}

// The usual week becomes the coming seven days, so holidays and closures are planned around.
export function withComingWeek(list: { id: string }[]) {
  const d = readHours();
  list.forEach((s) => { const x = d.shops[s.id]; if (x?.h) Object.assign(s, week(x)); });
}

// Today, unless every one of these shops has already closed for the day (late): then tomorrow.
export function firstDay(list: RShop[], n: { day: number; m: number }) {
  const left = list.some((s) => s.h[n.day] && mins(closes(s.h[n.day]!)) > n.m);
  return { day: left ? n.day : (n.day + 1) % 7, late: !left };
}

// The map only loads once it is on screen (on phones: once someone asks for it).
export function lazyRouteMap(el: HTMLElement) {
  let api: { update: (s: MapStop[]) => void; resize: () => void } | null = null;
  let stops: RShop[] = [];
  const push = () => api?.update(stops.map((s, i) => ({ n: i + 1, lat: s.lat, lng: s.lng, name: s.name, url: s.url })));
  new IntersectionObserver((es, io) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    import("./map.ts").then((m) => { api = m.mountRouteMap(el); push(); });
  }, { rootMargin: "300px" }).observe(el);
  return {
    set(list: RShop[]) { stops = list; push(); },
    shown() { api?.resize(); push(); },
  };
}

// The phone-only map button: shows or hides the map panel, which then loads.
export function toggleMap(wrap: HTMLElement, b: HTMLElement, map: { shown: () => void }) {
  const on = wrap.classList.toggle("is-open");
  b.setAttribute("aria-expanded", String(on)); b.textContent = on ? "Hide map" : "Show on map";
  if (on) { map.shown(); wrap.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
}
export const mapToggleBtn = (wrap: HTMLElement) => { const on = wrap.classList.contains("is-open"); return `<button type="button" class="btn sm light plan-map-toggle" data-plan-map-toggle aria-expanded="${on}">${on ? "Hide map" : "Show on map"}</button>`; };
