import { readHours, status } from "./hours";
import { esc } from "./dom";
import { DAY_LONG } from "../data/site";

// Filtering happens in the browser over server-rendered items, so every shop is still a
// real link on the page for search engines. Filters live in the URL, so any view can be shared.
const hours = readHours();
const cityName: Record<string, string> = JSON.parse(document.getElementById("guide-cities")!.textContent!);
const results = document.getElementById("results")!;
const items = [...results.querySelectorAll<HTMLElement>(".res")];
const GROUPS = ["city", "type", "cat", "f", "price"] as const;
type Key = (typeof GROUPS)[number];
type State = { q: string; city: string[]; type: string[]; cat: string[]; f: string[]; price: string[]; when: string; sort: string; view: string };

const fromUrl = (): State => {
  const p = new URLSearchParams(location.search), list = (k: string) => (p.get(k) || "").split(",").filter(Boolean);
  return { q: p.get("q") || "", city: list("city"), type: list("type"), cat: list("cat"), f: list("f"), price: list("price"), when: p.get("when") || "", sort: p.get("sort") || "rec", view: p.get("view") || "grid" };
};
let S = fromUrl();
const toUrl = () => {
  const p = new URLSearchParams();
  if (S.q) p.set("q", S.q);
  GROUPS.forEach((g) => S[g].length && p.set(g, S[g].join(",")));
  if (S.when) p.set("when", S.when);
  if (S.sort !== "rec") p.set("sort", S.sort);
  if (S.view !== "grid") p.set("view", S.view);
  const q = p.toString(); history.replaceState(null, "", location.pathname + (q ? "?" + q : ""));
};

const has = (el: HTMLElement, attr: string, v: string) => (el.dataset[attr] || "").split(",").includes(v);
const test: Record<Key, (el: HTMLElement, v: string) => boolean> = {
  city: (el, v) => el.dataset.city === v,
  type: (el, v) => el.dataset.type === v,
  cat: (el, v) => has(el, "cats", v),
  f: (el, v) => has(el, "features", v),
  price: (el, v) => el.dataset.price === v,
};
const whenTest = (el: HTMLElement, v: string) => {
  if (!v) return true;
  // Unconfirmed hours never match an "open" filter.
  const s = hours.shops[el.dataset.slug!]; if (!s || !s.h) return false;
  return v === "now" ? status(s).open : !!s.h[Number(v)];
};
function matches(el: HTMLElement, skip: string | null = null) {
  if (S.q && !el.dataset.text!.includes(S.q.toLowerCase())) return false;
  for (const g of GROUPS) {
    if (g === skip || !S[g].length) continue;
    // Features must all match; other groups match any selected option.
    if (g === "f" ? !S.f.every((v) => test.f(el, v)) : !S[g].some((v) => test[g](el, v))) return false;
  }
  return skip === "when" || whenTest(el, S.when);
}
function count(g: string, v: string) {
  if (g === "when") return items.filter((el) => matches(el, "when") && whenTest(el, v)).length;
  return items.filter((el) => matches(el, g === "f" ? null : g) && test[g as Key](el, v)).length;
}

const labelFor = (g: string, v: string) => document.querySelector<HTMLElement>(`#side-groups [data-sg="${g}"][data-sv="${CSS.escape(v)}"]`)?.firstChild?.textContent || v;
const X = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.5"/></svg>';

function paint() {
  // Pills: pressed state and live counts
  document.querySelectorAll<HTMLButtonElement>("#side-groups [data-sg]").forEach((b) => {
    const g = b.dataset.sg!, v = b.dataset.sv!;
    const on = g === "when" ? S.when === v : (S[g as Key] as string[]).includes(v);
    const c = count(g, v);
    b.setAttribute("aria-pressed", String(on)); b.disabled = c === 0 && !on;
    b.querySelector("small")!.textContent = String(c);
  });
  document.querySelectorAll<HTMLButtonElement>("#side-groups [data-sort]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sort === S.sort)));
  (document.getElementById("sort") as HTMLSelectElement).value = S.sort;
  document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === S.view)));

  // Visible items, in order
  const vis = items.filter((el) => matches(el)), shown = new Set(vis);
  const byName = (a: HTMLElement, b: HTMLElement) => a.dataset.name!.localeCompare(b.dataset.name!);
  const order = [...vis];
  if (S.sort === "rec") order.sort((a, b) => Number(a.dataset.order) - Number(b.dataset.order));
  if (S.sort === "az") order.sort(byName);
  if (S.sort === "open") order.sort((a, b) => { const sa = hours.shops[a.dataset.slug!], sb = hours.shops[b.dataset.slug!];
    return Number(status(sb).open) - Number(status(sa).open) || byName(a, b); });
  const cityOrder = Object.keys(cityName);
  if (S.sort === "city") order.sort((a, b) => cityOrder.indexOf(a.dataset.city!) - cityOrder.indexOf(b.dataset.city!) || byName(a, b));

  results.querySelectorAll(".group-h").forEach((h) => h.remove());
  items.forEach((el) => el.classList.toggle("is-hidden", !shown.has(el)));
  let last = "";
  order.forEach((el) => {
    if (S.sort === "city" && el.dataset.city !== last) {
      last = el.dataset.city!;
      const h = document.createElement("div"); h.className = "group-h";
      h.innerHTML = `<h2 class="h2">${esc(cityName[last])}</h2><a class="lnk" href="/${last}/">The guide</a>`;
      results.appendChild(h);
    }
    results.appendChild(el);
  });
  items.filter((el) => !shown.has(el)).forEach((el) => results.appendChild(el));
  results.classList.toggle("view-list", S.view === "list");
  results.classList.toggle("is-hidden", vis.length === 0);
  document.getElementById("empty")!.classList.toggle("is-hidden", vis.length > 0);

  // Counts and active filters
  document.getElementById("rcount")!.textContent = `${vis.length} of ${items.length}.`;
  const n = GROUPS.reduce((a, g) => a + S[g].length, 0) + (S.when ? 1 : 0);
  document.getElementById("mfilters")!.textContent = n ? `Filters (${n})` : "Filters";
  document.getElementById("sheet-show")!.textContent = `Show ${vis.length} ${vis.length === 1 ? "address" : "addresses"}`;
  const act: string[] = [];
  if (S.q) act.push(`<button class="achip" data-rm="q">“${esc(S.q)}” ${X}</button>`);
  GROUPS.forEach((g) => S[g].forEach((v) => act.push(`<button class="achip" data-rm="${g}" data-v="${esc(v)}" aria-label="Remove ${esc(labelFor(g, v))}">${esc(labelFor(g, v))} ${X}</button>`)));
  if (S.when) act.push(`<button class="achip" data-rm="when">${S.when === "now" ? "Open now" : "Open on " + DAY_LONG[Number(S.when)]} ${X}</button>`);
  if (act.length > 1) act.push(`<button class="link-btn" data-clear>Clear all</button>`);
  const active = document.getElementById("active")!;
  active.innerHTML = act.join(""); active.style.display = act.length ? "flex" : "none";
  document.dispatchEvent(new CustomEvent("guide:repaint"));
}
const commit = () => { toUrl(); paint(); };

/* Mobile: the filter panel opens as a bottom sheet */
const panel = document.getElementById("side-groups")!, scrim = document.querySelector<HTMLElement>(".scrim")!, mbtn = document.getElementById("mfilters")!;
const sheet = (open: boolean) => {
  panel.classList.toggle("sheet-open", open); scrim.hidden = !open; document.body.classList.toggle("lock", open);
  mbtn.setAttribute("aria-expanded", String(open));
  // Open as a bottom sheet it behaves as a modal dialog; on wide screens it is just the sidebar.
  if (open) { panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); } else { panel.setAttribute("role", "region"); panel.removeAttribute("aria-modal"); }
  if (open) panel.querySelector<HTMLElement>("[data-close-sheet]")?.focus(); else mbtn.focus();
};
mbtn.addEventListener("click", () => sheet(true));

document.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("button,[data-close-sheet]"); if (!t) return;
  const d = t.dataset;
  if (d.sg) {
    const g = d.sg, v = d.sv!;
    if (g === "when") S.when = S.when === v ? "" : v;
    else { const arr = S[g as Key] as string[]; S[g as Key] = arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]; }
    commit();
  } else if (d.sort) { S.sort = d.sort; commit(); }
  else if (d.view) { S.view = d.view; commit(); }
  else if (d.rm) {
    if (d.rm === "q") { S.q = ""; (document.getElementById("q") as HTMLInputElement).value = ""; }
    else if (d.rm === "when") S.when = "";
    else S[d.rm as Key] = (S[d.rm as Key] as string[]).filter((x) => x !== d.v);
    commit();
  } else if ("clear" in d) { S = { ...fromUrl(), q: "", city: [], type: [], cat: [], f: [], price: [], when: "", sort: S.sort, view: S.view }; (document.getElementById("q") as HTMLInputElement).value = ""; commit(); }
  else if ("closeSheet" in d) sheet(false);
});
document.getElementById("q")!.addEventListener("input", (e) => { S.q = (e.target as HTMLInputElement).value; commit(); });
document.getElementById("sort")!.addEventListener("change", (e) => { S.sort = (e.target as HTMLSelectElement).value; commit(); });
document.addEventListener("keydown", (e) => {
  if (!panel.classList.contains("sheet-open")) return;
  if (e.key === "Escape") { sheet(false); return; }
  if (e.key !== "Tab") return;
  // Keep Tab inside the open sheet.
  const f = [...panel.querySelectorAll<HTMLElement>("button:not([disabled]),input,select,a[href]")].filter((x) => x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1], a = document.activeElement;
  if (e.shiftKey && (a === first || !panel.contains(a))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (a === last || !panel.contains(a))) { e.preventDefault(); first.focus(); }
});

(document.getElementById("q") as HTMLInputElement).value = S.q;
paint();
setInterval(() => { if (S.when === "now" || S.sort === "open") paint(); }, 60_000);
