// Guides page: find a city, filter by country or by what you're looking for, and arrange the
// list by country, A to Z or by size. The choice lives in the address bar so it can be shared.
export function initGuides() {
  const items = [...document.querySelectorAll<HTMLElement>(".gl-item")];
  if (!items.length) return;
  const q = document.getElementById("gq") as HTMLInputElement;
  const groups = document.getElementById("gl-groups")!, flat = document.getElementById("gl-flat")!;
  const count = document.getElementById("gcount")!, empty = document.getElementById("gempty")!;
  const map = document.querySelector<HTMLElement>("[data-points-map]");
  const home = new Map(items.map((el) => [el, el.parentElement!]));
  const cats = new Map(items.map((el) => [el, JSON.parse(el.dataset.cats || "{}") as Record<string, number>]));
  const catName = Object.fromEntries([...document.querySelectorAll<HTMLElement>("[data-gcat]")].map((b) => [b.dataset.gcat!, b.textContent!.trim().toLowerCase()]));
  const addr = (n: number) => `${n} ${n === 1 ? "address" : "addresses"}`;

  const url = new URLSearchParams(location.search);
  const state = { q: url.get("q") ?? "", country: url.get("country") ?? "", cat: url.get("cat") ?? "", sort: url.get("sort") ?? "country" };
  q.value = state.q;
  // Grouping by country means nothing once one country is picked, so the list jumps to "Most addresses"
  // (and back to "Country" when the filter is cleared, unless the visitor chose a sort themselves).
  let autoSort = false;
  if (state.country && !url.has("sort")) { state.sort = "most"; autoSort = true; }

  const press = (sel: string, key: string, val: string) =>
    document.querySelectorAll<HTMLElement>(sel).forEach((b) => b.setAttribute("aria-pressed", String((b.dataset[key] ?? "") === val)));

  function render() {
    const words = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = items.filter((el) => {
      if (state.country && el.dataset.country !== state.country) return false;
      if (state.cat && !cats.get(el)![state.cat]) return false;
      return words.every((w) => el.dataset.text!.includes(w));
    });
    const on = new Set(shown);
    items.forEach((el) => {
      el.hidden = !on.has(el);
      const n = state.cat ? cats.get(el)![state.cat] ?? 0 : Number(el.dataset.n);
      el.querySelector("[data-gc-count]")!.textContent = state.cat ? `${n} ${catName[state.cat] ?? state.cat}` : addr(n);
    });

    if (state.sort === "country") {
      items.forEach((el) => home.get(el)!.appendChild(el));
      groups.querySelectorAll<HTMLElement>(".gl-country").forEach((s) => (s.hidden = !s.querySelector(".gl-item:not([hidden])")));
      groups.hidden = false; flat.hidden = true;
    } else {
      const val = (el: HTMLElement) => state.cat ? cats.get(el)![state.cat] ?? 0 : Number(el.dataset.n);
      [...items].sort((a, b) => state.sort === "most" ? val(b) - val(a) || a.dataset.name!.localeCompare(b.dataset.name!) : a.dataset.name!.localeCompare(b.dataset.name!))
        .forEach((el) => flat.appendChild(el));
      groups.hidden = true; flat.hidden = false;
    }
    empty.hidden = shown.length > 0;
    const total = shown.reduce((a, el) => a + (state.cat ? cats.get(el)![state.cat] ?? 0 : Number(el.dataset.n)), 0);
    count.textContent = shown.length === items.length && !state.cat ? "" : `${shown.length} ${shown.length === 1 ? "guide" : "guides"}, ${addr(total)}`;

    press("[data-gcountry]", "gcountry", state.country);
    press("[data-gcat]", "gcat", state.cat);
    press("[data-gsort]", "gsort", state.sort);

    const filtered = shown.length !== items.length;
    if (map) { map.dataset.filter = filtered ? shown.map((el) => el.dataset.id).join(",") : ""; map.dispatchEvent(new CustomEvent("guide:filter")); }

    const p = new URLSearchParams();
    if (state.q.trim()) p.set("q", state.q.trim());
    if (state.country) p.set("country", state.country);
    if (state.cat) p.set("cat", state.cat);
    if (state.sort !== "country") p.set("sort", state.sort);
    history.replaceState(null, "", `${location.pathname}${p.toString() ? "?" + p : ""}${location.hash}`);
  }

  q.addEventListener("input", () => { state.q = q.value; render(); });
  document.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-gcountry],[data-gcat],[data-gsort],[data-greset]");
    if (!t) return;
    if (t.dataset.gcountry !== undefined) {
      state.country = state.country === t.dataset.gcountry ? "" : t.dataset.gcountry;
      if (state.country && state.sort === "country") { state.sort = "most"; autoSort = true; }
      else if (!state.country && autoSort) { state.sort = "country"; autoSort = false; }
    }
    else if (t.dataset.gcat !== undefined) state.cat = state.cat === t.dataset.gcat ? "" : t.dataset.gcat;
    else if (t.dataset.gsort) { state.sort = t.dataset.gsort; autoSort = false; }
    else { Object.assign(state, { q: "", country: "", cat: "" }); if (autoSort) state.sort = "country"; autoSort = false; q.value = ""; }
    render();
  });
  render();
}
