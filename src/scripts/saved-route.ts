// Saved page: plan a walking route through your saved shops in one city, for a chosen day,
// with a map, walking times and Google Maps links.
import { DAY_LONG } from "../data/site";
import { localNow, mins, closes, rangesText, type Day } from "./hours";
import { esc, plural, savedIds as savedList, SAVED_KEY } from "./dom";
import { metres, legText, km, walkOrder, duration, mapsLinks, dayPicker, dayWord, stopRow, toggleMap, mapToggleBtn, planShell, withComingWeek, firstDay, type RShop } from "./route";

// h is null when the shop's hours aren't confirmed: it can be saved, but not planned around.
type Raw = { name: string; cat: string; cats: string; hood: string; address: string; lat: number; lng: number; web: string; url: string; cityId: string; path: string; h: Day[] | null };
type City = { id: string; name: string; tz: string; url: string };
type SShop = RShop & { hood: string; cats: string; web: string; city: string; why?: string[] };
const data: { shops: Record<string, Raw>; cities: City[] } = JSON.parse(document.getElementById("guide-export")!.textContent!);
const unknown = new Set(Object.entries(data.shops).filter(([, s]) => !s.h).map(([id]) => id));
const shops: SShop[] = Object.entries(data.shops).map(([id, s]) => ({ id, name: s.name, url: s.path, address: s.address, lat: s.lat, lng: s.lng, h: s.h ?? [null, null, null, null, null, null, null], hood: s.hood, cats: s.cats, web: s.web, city: s.cityId }));
withComingWeek(shops);

const KEY_VIEW = "guide-saved-view";
const savedIds = () => new Set(savedList());
const box = document.querySelector<HTMLElement>("[data-saved-route]")!;
const tools = document.querySelector<HTMLElement>("[data-saved-tools]")!;
const exportsEl = document.querySelector<HTMLElement>("[data-saved-exports]")!;
const helpEl = document.getElementById("maps-help")!;
const list = document.querySelector<HTMLElement>("[data-saved-list]")!;

const st = { view: "route", city: "", day: -1, hood: "", late: false };
try { if (localStorage.getItem(KEY_VIEW) === "list") st.view = "list"; } catch {}

const { controls, main, statusEl, mapWrap, map } = planShell(box);
// On phones the map starts open above the stops; "Hide map" folds it away.
mapWrap.classList.add("is-open");

// Saved shops by city, busiest first.
const groups = () => {
  const ids = savedIds();
  return data.cities.map((c) => ({ c, list: shops.filter((s) => ids.has(s.id) && s.city === c.id) })).filter((g) => g.list.length).sort((a, b) => b.list.length - a.list.length);
};
// Today, unless every saved shop in the city has already shut: then tomorrow.
const startDay = (c: City, inCity: SShop[]) => {
  const { day, late } = firstDay(inCity, localNow(c.tz));
  st.late = late; return day;
};

/* What the route is right now; the page and the PDF both draw from this. */
function compute() {
  const gs = groups();
  if (!gs.length) return null;
  let g = gs.find((x) => x.c.id === st.city);
  if (!g) { g = gs[0]; st.city = g.c.id; st.day = -1; st.hood = ""; }
  const c = g.c, n = localNow(c.tz);
  if (st.day < 0) st.day = startDay(c, g.list);
  const day = st.day, isToday = day === n.day;
  const shut = isToday ? g.list.filter((s) => s.h[day] && mins(closes(s.h[day]!)) <= n.m) : [];
  const open = g.list.filter((s) => s.h[day] && !shut.includes(s));
  const hoodN = new Map<string, number>();
  open.forEach((s) => hoodN.set(s.hood, (hoodN.get(s.hood) ?? 0) + 1));
  if (st.hood && !hoodN.has(st.hood)) st.hood = "";
  const pool = st.hood ? open.filter((s) => s.hood === st.hood) : open;
  const route = walkOrder(pool, day, isToday ? n.m : 0);
  const off = g.list.filter((s) => !pool.includes(s)).map((s) => ({ s, why: unknown.has(s.id) ? "hours not confirmed" : !s.h[day] ? `closed ${dayWord(n.day, day)}${s.why?.[day] ? `, ${s.why[day]}` : ""}` : shut.includes(s) ? "closed for today" : `in ${s.hood}` }));
  return { gs, c, n, day, isToday, route, off, hoods: [...hoodN].sort((a, b) => b[1] - a[1]), word: dayWord(n.day, day) };
}

const chip = (attr: string, val: string, on: boolean, label: string, count?: number) =>
  `<button type="button" class="pill" ${attr}="${esc(val)}" aria-pressed="${on}">${esc(label)}${count !== undefined ? `<small>${count}</small>` : ""}</button>`;
const summary = (r: RShop[]) => r.length > 1 ? `${plural(r.length, "stop")} in walking order, about ${km(r).toFixed(1)} km on foot. ${duration(r).replace(/^a/, "A")} with time to browse.` : `${plural(r.length, "stop")}.`;

function render(focus?: string) {
  const r = compute();
  const on = !!r && st.view === "route";
  box.classList.toggle("is-hidden", !on);
  list.classList.toggle("is-hidden", on);
  document.querySelectorAll<HTMLElement>("[data-saved-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.savedView === st.view)));
  // The PDF and Maps buttons sit with the view switch; a route takes them in after its Google Maps button.
  // Take them back first, as the route below is redrawn from scratch.
  tools.append(exportsEl, helpEl);
  if (!r) { map.set([]); return; }
  const { gs, c, n, day, isToday, route, off, hoods, word } = r;
  // Splitting by area only helps once the list is too long for one easy walk.
  const showHoods = hoods.length > 1 && (st.hood || route.length > 6);
  controls.innerHTML = `${gs.length > 1 ? `<div class="plan-row"><span class="plan-lab" id="sr-city-l">City</span><div class="chips" role="group" aria-labelledby="sr-city-l">${gs.map((g) => chip("data-sr-city", g.c.id, g.c.id === c.id, g.c.name, g.list.length)).join("")}</div></div>` : ""}
    <div class="plan-row">${dayPicker(n.day, day)}</div>
    ${showHoods ? `<div class="plan-row"><span class="plan-lab" id="sr-hood-l">Where</span><div class="chips" role="group" aria-labelledby="sr-hood-l">${chip("data-sr-hood", "", !st.hood, "Everywhere")}${hoods.map(([h, k]) => chip("data-sr-hood", h, st.hood === h, h, k)).join("")}</div></div>` : ""}`;

  const lateNote = st.late ? `<p class="plan-note small">Your saved shops in ${esc(c.name)} have all closed for today, so here's tomorrow.</p>` : "";
  const offNote = off.length ? `Not on this route: ${off.map((o) => `${o.s.name} (${o.why})`).join(", ")}.` : "";
  const long = route.length > 1 && route.length * 40 > 7 * 60 ? " That's a full day: pick an area above to split it up." : "";
  const head = `<div class="plan-head"><h2 class="h3">Your ${esc(c.name)} route, ${esc(word)}</h2>${offNote ? `<p class="plan-line small">${esc(offNote)}</p>` : ""}<p class="small muted">${route.length ? esc(summary(route) + long) : ""}</p></div>`;
  const body = route.length
    ? `<ol class="route">${route.map((s, i) => stopRow({ s, k: i + 1, day, isToday, now: n.m, leg: i ? legText(metres(route[i - 1], s)) : "", meta: [s.cats, st.hood ? "" : s.hood].filter(Boolean).join(" · ") })).join("")}</ol>
      <div class="plan-actions">${mapsLinks(route).map((l, i) => `<a class="btn sm${i ? " light" : ""}" href="${esc(l.url)}" target="_blank" rel="noopener">${l.label}</a>`).join("")}${mapToggleBtn(mapWrap)}</div>`
    : `<div class="plan-empty">None of your saved shops in ${esc(c.name)} are open ${esc(word)}. Try another day.</div>`;
  main.innerHTML = lateNote + head + body + `<div class="plan-foot"><span class="small muted">Stops are ordered around opening hours, about 40 minutes in each.</span>
    <span class="plan-links"><a class="lnk" href="${esc(c.url)}">Add more from the ${esc(c.name)} guide</a></span></div>`;
  const actions = main.querySelector(".plan-actions");
  if (on && actions) { actions.append(exportsEl); actions.after(helpEl); }
  statusEl.textContent = `${c.name} ${word}: ${plural(route.length, "stop")}.`;
  box.classList.toggle("has-map", route.length > 0);
  map.set(route);
  document.dispatchEvent(new CustomEvent("guide:repaint"));
  if (focus) (box.querySelector(focus) as HTMLElement | null)?.focus();
}

document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("button"); if (!b) return;
  const d = b.dataset;
  if (d.savedView) { st.view = d.savedView; try { localStorage.setItem(KEY_VIEW, st.view); } catch {} return render(); }
  // Saving or unsaving anywhere on the page changes the route; redraw once site.ts has stored it.
  if (d.save) { setTimeout(() => render(box.contains(b) ? `[data-save="${CSS.escape(d.save!)}"]` : undefined)); return; }
  if (!box.contains(b)) return;
  if (d.srCity !== undefined) { st.city = d.srCity; st.day = -1; st.hood = ""; return render(`[data-sr-city="${CSS.escape(st.city)}"]`); }
  if (d.planDay !== undefined) { st.day = Number(d.planDay); st.late = false; return render(`[data-plan-day="${st.day}"]`); }
  if (d.srHood !== undefined) { st.hood = d.srHood; return render(`[data-sr-hood="${CSS.escape(st.hood)}"]`); }
  if (d.planMapToggle !== undefined) toggleMap(mapWrap, b, map);
});
window.addEventListener("storage", (e) => { if (e.key === SAVED_KEY) render(); });
// Back from a guide where more shops were saved, the page comes back from memory as it was: redraw.
window.addEventListener("pageshow", (e) => { if (e.persisted) render(); });
render();

/* For the PDF: the route as shown, or null when the page shows the plain list. */
export function routeForPrint() {
  const r = st.view === "route" ? compute() : null;
  if (!r) return null;
  const { c, n, day, route, off } = r;
  // The actual date of the chosen day, counted from today in the city.
  const date = new Date(); date.setDate(date.getDate() + ((day - n.day + 7) % 7));
  const when = `${DAY_LONG[day]} ${date.toLocaleDateString(undefined, { day: "numeric", month: "long" })}`;
  return {
    title: `${c.name}${st.hood ? `, ${st.hood}` : ""} route`,
    sub: `${when}. ${route.length ? summary(route) : "Nothing saved is open that day."}`,
    stops: route.map((s, i) => ({ n: i + 1, name: s.name, meta: [s.cats, s.hood].filter(Boolean).join(", "), address: s.address, web: s.web, hours: s.h[day] ? rangesText(s.h[day]!) : "", leg: i ? legText(metres(route[i - 1], s)) : "" })),
    off: off.map((o) => `${o.s.name} (${o.why})`),
    links: mapsLinks(route),
  };
}
