

/* ---------- Search suggestions ---------- */
type Idx = { cities: { name: string; url: string; n: number }[]; shops: { name: string; city: string; url: string }[]; features: { name: string; url: string }[] };
const idx: Idx = JSON.parse(document.getElementById("guide-search")!.textContent!);
const form = document.getElementById("hero-form") as HTMLFormElement | null;
if (form) initSearch(form);
function initSearch(form: HTMLFormElement) {
const input = document.getElementById("hq") as HTMLInputElement;
const box = document.getElementById("suggest")!;
const status = document.getElementById("suggest-status");
const addr = (n: number) => `${n} ${n === 1 ? "address" : "addresses"}`;
// The full address of a link on this site, or null for anything else ("javascript:", another site).
// Full, not just the path: a path can start with "//", which a browser reads as another site.
const safeLocalUrl = (raw: string): string | null => {
  try {
    const url = new URL(raw, location.origin).href;
    if (url.startsWith(`${location.origin}/`)) return url;
  } catch {}
  return null;
};

input.addEventListener("input", () => {
  const q = input.value.trim().toLowerCase();
  if (!q) { box.classList.remove("show"); box.replaceChildren(); if (status) status.textContent = ""; return; }
  const out: HTMLAnchorElement[] = [];
  idx.cities.filter((c) => c.name.toLowerCase().includes(q)).forEach((c) => {
    const href = safeLocalUrl(c.url);
    if (!href) return;
    const a = document.createElement("a");
    a.setAttribute("href", href);
    a.append(document.createTextNode(c.name));
    const sm = document.createElement("small");
    sm.textContent = `Guide, ${addr(c.n)}`;
    a.append(sm);
    out.push(a);
  });
  idx.shops.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 5).forEach((s) => {
    const href = safeLocalUrl(s.url);
    if (!href) return;
    const a = document.createElement("a");
    a.setAttribute("href", href);
    a.append(document.createTextNode(s.name));
    const sm = document.createElement("small");
    sm.textContent = s.city;
    a.append(sm);
    out.push(a);
  });
  idx.features.filter((f) => f.name.toLowerCase().includes(q)).forEach((f) => {
    const href = safeLocalUrl(f.url);
    if (!href) return;
    const a = document.createElement("a");
    a.setAttribute("href", href);
    a.append(document.createTextNode(f.name));
    const sm = document.createElement("small");
    sm.textContent = "Feature";
    a.append(sm);
    out.push(a);
  });
  const all = document.createElement("a");
  all.setAttribute("href", `/addresses/?q=${encodeURIComponent(q)}`);
  all.textContent = `Search every address for “${q}”`;
  out.push(all);
  const shown = out.slice(0, 8);
  box.replaceChildren(...shown);
  box.classList.add("show");
  if (status) status.textContent = `${shown.length} suggestions. Press the down arrow to browse them.`;
});
form.addEventListener("submit", (e) => {
  const q = input.value.trim(); const city = idx.cities.find((c) => c.name.toLowerCase() === q.toLowerCase());
  if (!q) e.preventDefault();
  else if (city) {
    e.preventDefault();
    const safeUrl = safeLocalUrl(city.url);
    if (safeUrl) location.href = safeUrl;
  }
});
document.addEventListener("click", (e) => { if (!(e.target as HTMLElement).closest("#hero-form")) box.classList.remove("show"); });
// City shortcuts: a few by default; "All cities" or focusing the search box shows the rest.
const quick = document.getElementById("quick"), more = quick?.querySelector<HTMLButtonElement>("[data-quick-more]");
const label = more?.textContent ?? "";
const setQuick = (on: boolean) => {
  if (!quick || !more) return;
  quick.classList.toggle("is-open", on); more.setAttribute("aria-expanded", String(on)); more.textContent = on ? "Fewer cities" : label;
};
more?.addEventListener("click", () => setQuick(!quick!.classList.contains("is-open")));
input.addEventListener("focus", () => setQuick(true));
document.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  if (e.key === "Escape") { box.classList.remove("show"); if (status) status.textContent = ""; if (t.closest("#suggest")) input.focus(); }
  if (e.key === "ArrowDown" && t === input) { const f = box.querySelector<HTMLElement>("a"); if (f && box.classList.contains("show")) { e.preventDefault(); f.focus(); } }
  if ((e.key === "ArrowDown" || e.key === "ArrowUp") && t.closest("#suggest")) {
    e.preventDefault(); const a = [...box.querySelectorAll<HTMLElement>("a")], i = a.indexOf(t);
    (e.key === "ArrowDown" ? a[i + 1] : a[i - 1] || input)?.focus();
  }
});
}
